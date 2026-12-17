import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { ControlOperations } from "./control";
import { ControlError, controlOperations } from "./control";
import type { FormValue } from "./encoding";
import { parseFormEncoded, toFormValue } from "./encoding";
import type { RouteKey } from "./routes";
import type { FakeReply, FakeRequest } from "./service";
import { splitRouteKey } from "./service";
import { keepReply, StripeFake } from "./stripe";

/**
 * The transport around the Stripe fake: a plain node:http server (Hono is not
 * resolvable from this repo's root, and the sandbox adds no dependencies) that
 * decodes requests, records traffic and injects armed faults before the
 * service sees anything.
 *
 * The app under test runs in a separate `next start` process, so everything a
 * test needs at runtime — reset, fault injection, recorded traffic, seeding —
 * is also exposed over HTTP under `/__control/*`; `control.ts` owns that table
 * and `client.ts` wraps it.
 */

export interface RecordedRequest {
  route: RouteKey;
  method: string;
  path: string;
  /** Merged query string and form body parameters (v1 surface). */
  input: Record<string, FormValue>;
  /** Parsed JSON body (v2 surface). */
  json: FormValue;
  /** The Stripe-Account header, when the SDK acted as a connected account. */
  stripeAccount: string | null;
  idempotencyKey: string | null;
  status: number;
  injectedFailure: boolean;
  at: number;
}

export interface FaultOptions {
  /** HTTP status of the injected failure. Defaults to 500. */
  status?: number;
  /** How many consecutive requests fail. Defaults to 1. */
  times?: number;
  /** Requests to let through before the fault fires. Defaults to 0. */
  skip?: number;
  /**
   * Stripe stores the failure under the request's idempotency key and replays
   * it, as it does for a 5xx once the request started executing.
   */
  storedUnderKey?: boolean;
  /** The request runs, so its effect exists, and then the failure answers. */
  afterExecution?: boolean;
}

interface ArmedFault {
  /** Requests to let through before this fault fires. */
  skip: number;
  status: number;
  storedUnderKey: boolean;
  afterExecution: boolean;
}

interface CompiledRoute {
  key: RouteKey;
  method: string;
  segments: string[];
}

interface RouteMatch {
  key: RouteKey;
  params: Record<string, string>;
}

/**
 * The shape the control table is read through once a request has named an
 * operation, which is the only place the typed operations are widened.
 */
type ControlDispatch = Record<
  string,
  ((input: unknown) => unknown) | undefined
>;

const CONTROL_PREFIX = "/__control/";

function compileRoutes(keys: RouteKey[]): CompiledRoute[] {
  return keys.map((key) => {
    const { method, pattern } = splitRouteKey(key);
    return { key, method, segments: pattern.split("/").filter(Boolean) };
  });
}

/**
 * First match wins: no two keys in `routes.ts` can match the same request,
 * because any pair sharing a method and a segment count differs in a literal
 * segment (`/finalize` against `/send`, `/v1` against `/v2`).
 */
function matchRoute(
  routes: CompiledRoute[],
  method: string,
  path: string,
): RouteMatch | null {
  const segments = path.split("/").filter(Boolean);

  for (const route of routes) {
    if (route.method !== method || route.segments.length !== segments.length) {
      continue;
    }

    const params: Record<string, string> = {};
    let matched = true;

    for (let index = 0; index < segments.length; index += 1) {
      const expected = route.segments[index];
      const actual = segments[index];

      if (expected.startsWith(":")) {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } else if (expected !== actual) {
        matched = false;
        break;
      }
    }

    if (matched) {
      return { key: route.key, params };
    }
  }

  return null;
}

async function readBody(message: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of message) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function headerValue(
  message: IncomingMessage,
  name: string,
): string | undefined {
  const value = message.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/** Parses a JSON body, or logs and answers null — a silent failure is a bug. */
function parseJson(raw: string, label: string): FormValue {
  try {
    return toFormValue(JSON.parse(raw));
  } catch (error) {
    console.error(`[fake-services] invalid JSON in ${label}`, error);
    return null;
  }
}

function send(response: ServerResponse, reply: FakeReply): void {
  response.writeHead(reply.status, {
    "content-type": "application/json",
    ...reply.headers,
  });
  response.end(JSON.stringify(reply.body ?? {}));
}

export class FakeServices {
  readonly stripe: StripeFake;

  private readonly server: Server;
  private readonly routes: CompiledRoute[];
  private readonly operations: ControlOperations;
  private readonly faults = new Map<RouteKey, ArmedFault[]>();
  private readonly holds = new Map<
    RouteKey,
    { arrive: () => void; released: Promise<void> }[]
  >();
  private readonly remoteHolds = new Map<
    RouteKey,
    { held: boolean; release: () => void }
  >();
  private recorded: RecordedRequest[] = [];

  constructor() {
    this.stripe = new StripeFake();
    this.routes = compileRoutes(Object.keys(this.stripe.routes) as RouteKey[]);
    this.operations = controlOperations(this.stripe, this);
    this.server = createServer((message, response) => {
      void this.dispatch(message, response).catch((error: unknown) => {
        console.error("[fake-services] request failed", error);
        send(response, this.stripe.errorEnvelope(500, "Fake server error."));
      });
    });
  }

  async start(port: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(port, "127.0.0.1", () => {
        this.server.removeListener("error", reject);
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  get port(): number {
    const address = this.server.address();
    if (address === null || typeof address === "string") {
      throw new Error("Fake services server is not listening.");
    }
    return address.port;
  }

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** Drops recorded traffic, armed faults and every Stripe record. */
  reset(): void {
    this.stripe.reset();
    this.clearTraffic();
  }

  /** Drops recorded traffic and armed faults, keeping the Stripe records. */
  clearTraffic(): void {
    this.faults.clear();
    this.holds.clear();
    for (const route of [...this.remoteHolds.keys()]) this.release(route);
    this.recorded = [];
  }

  failNext(route: RouteKey, options: FaultOptions = {}): void {
    const queue = this.faults.get(route) ?? [];
    const times = options.times ?? 1;
    for (let index = 0; index < times; index += 1) {
      queue.push({
        skip: index === 0 ? (options.skip ?? 0) : 0,
        status: options.status ?? 500,
        storedUnderKey: options.storedUnderKey ?? false,
        afterExecution: options.afterExecution ?? false,
      });
    }
    this.faults.set(route, queue);
  }

  /**
   * Holds the next request to `route` until `release` is called, so a test
   * can order two concurrent callers. `arrived` settles once that request is
   * held. In process only.
   */
  holdNext(route: RouteKey): { arrived: Promise<void>; release: () => void } {
    let arrive: () => void = () => {};
    let release: () => void = () => {};
    const arrived = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const hold = { arrive, released };
    this.holds.set(route, [...(this.holds.get(route) ?? []), hold]);
    return { arrived, release };
  }

  /** `holdNext` for a test in another process, which polls `isHeld`. */
  hold(route: RouteKey): void {
    const { arrived, release } = this.holdNext(route);
    const entry = { held: false, release };
    void arrived.then(() => {
      entry.held = true;
    });
    this.remoteHolds.set(route, entry);
  }

  isHeld(route: RouteKey): boolean {
    return this.remoteHolds.get(route)?.held ?? false;
  }

  release(route: RouteKey): void {
    this.remoteHolds.get(route)?.release();
    this.remoteHolds.delete(route);
  }

  requests(route?: RouteKey): RecordedRequest[] {
    return route === undefined
      ? [...this.recorded]
      : this.recorded.filter((request) => request.route === route);
  }

  requestCount(route: RouteKey): number {
    return this.requests(route).length;
  }

  lastRequest(route: RouteKey): RecordedRequest | undefined {
    return this.requests(route).at(-1);
  }

  private takeFault(route: RouteKey): ArmedFault | null {
    const queue = this.faults.get(route);
    const head = queue?.[0];
    if (queue === undefined || head === undefined) {
      return null;
    }

    if (head.skip > 0) {
      head.skip -= 1;
      return null;
    }

    queue.shift();
    return head;
  }

  private async dispatch(
    message: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const url = new URL(message.url ?? "/", "http://fake.local");
    const method = (message.method ?? "GET").toUpperCase();
    const rawBody = await readBody(message);

    if (url.pathname.startsWith(CONTROL_PREFIX)) {
      send(response, this.runControl(url.pathname, rawBody));
      return;
    }

    const match = matchRoute(this.routes, method, url.pathname);
    if (match === null) {
      send(
        response,
        this.stripe.errorEnvelope(
          404,
          `Unrecognized request URL (${method}: ${url.pathname}).`,
        ),
      );
      return;
    }

    const contentType = headerValue(message, "content-type") ?? "";
    const isJson = contentType.includes("application/json");

    const input = {
      ...parseFormEncoded(url.search.replace(/^\?/, "")),
      ...(isJson ? {} : parseFormEncoded(rawBody)),
    };
    const json =
      isJson && rawBody.length > 0 ? parseJson(rawBody, "request body") : null;

    const headers: Record<string, string | undefined> = {};
    for (const [name, value] of Object.entries(message.headers)) {
      headers[name] = Array.isArray(value) ? value[0] : value;
    }

    const request: FakeRequest = { params: match.params, input, json, headers };

    const hold = this.holds.get(match.key)?.shift();
    if (hold !== undefined) {
      hold.arrive();
      await hold.released;
    }

    const fault = this.takeFault(match.key);
    const reply =
      fault !== null
        ? this.injectFault(match.key, fault, request)
        : this.answer(match.key, request);

    this.recorded.push({
      route: match.key,
      method,
      path: url.pathname,
      input,
      json,
      stripeAccount: headers["stripe-account"] ?? null,
      idempotencyKey: headers["idempotency-key"] ?? null,
      status: reply.status,
      injectedFailure: fault !== null,
      at: Date.now(),
    });

    send(response, reply);
  }

  private answer(route: RouteKey, request: FakeRequest): FakeReply {
    return (
      this.stripe.authenticate(request) ?? this.stripe.routes[route](request)
    );
  }

  private injectFault(
    route: RouteKey,
    fault: ArmedFault,
    request: FakeRequest,
  ): FakeReply {
    if (fault.afterExecution) {
      this.answer(route, request);
    }
    const reply = this.stripe.errorEnvelope(
      fault.status,
      `Injected failure for ${route}.`,
    );
    if (fault.storedUnderKey) {
      keepReply(this.stripe.store.idempotency, request, reply);
    }
    return reply;
  }

  private runControl(pathname: string, rawBody: string): FakeReply {
    const name = pathname.slice(CONTROL_PREFIX.length);
    const operation = (this.operations as unknown as ControlDispatch)[name];

    if (operation === undefined) {
      return { status: 404, body: { error: `Unknown control call: ${name}.` } };
    }

    const input = rawBody.length > 0 ? parseJson(rawBody, "control body") : {};
    if (input === null) {
      return { status: 400, body: { error: "Invalid JSON body." } };
    }

    try {
      return { status: 200, body: operation(input) };
    } catch (error) {
      if (error instanceof ControlError) {
        return { status: error.status, body: { error: error.message } };
      }
      throw error;
    }
  }
}

export async function startFakeServices(port: number): Promise<FakeServices> {
  const services = new FakeServices();
  await services.start(port);
  return services;
}
