import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { FormValue } from "./encoding";
import { parseFormEncoded } from "./encoding";
import type { RouteKey } from "./routes";
import type { FakeReply, FakeRequest } from "./service";
import { isRecord, splitRouteKey } from "./service";
import {
  type BalanceAmount,
  type ConnectAccountSeed,
  type PayInvoiceOptions,
  type StripeCustomerSeed,
  StripeFake,
} from "./stripe";

/**
 * The transport around the Stripe fake: a plain node:http server (Hono is not
 * resolvable from this repo's root, and the sandbox adds no dependencies) that
 * decodes requests, records traffic and injects armed faults before the
 * service sees anything.
 *
 * The app under test runs in a separate `next start` process, so everything a
 * test needs at runtime — reset, fault injection, recorded traffic, seeding —
 * is also exposed over HTTP under `/__control/*`; `client.ts` wraps those
 * endpoints. The same methods exist in-process for tests that own the server.
 */

export interface RecordedRequest {
  route: RouteKey;
  method: string;
  path: string;
  /** Merged query string and form body parameters (v1 surface). */
  input: Record<string, FormValue>;
  /** Parsed JSON body (v2 surface). */
  json: unknown;
  /** The Stripe-Account header, when the SDK acted as a connected account. */
  stripeAccount: string | null;
  status: number;
  injectedFailure: boolean;
  at: number;
}

export interface FaultOptions {
  /** HTTP status of the injected failure. Defaults to 500. */
  status?: number;
  /** How many consecutive requests fail. Defaults to 1. */
  times?: number;
}

interface ArmedFault {
  /** Requests to let through before this fault fires. */
  skip: number;
  status: number;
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

function compileRoutes(keys: RouteKey[]): CompiledRoute[] {
  return keys.map((key) => {
    const { method, pattern } = splitRouteKey(key);
    return { key, method, segments: pattern.split("/").filter(Boolean) };
  });
}

/**
 * Longest-literal-match routing, so `POST /v1/invoices/:id/finalize` beats
 * `POST /v1/invoices/:id` and a literal segment beats a parameter at the same
 * position.
 */
function matchRoute(
  routes: CompiledRoute[],
  method: string,
  path: string,
): RouteMatch | null {
  const segments = path.split("/").filter(Boolean);
  let best: { match: RouteMatch; literals: number } | null = null;

  for (const route of routes) {
    if (route.method !== method || route.segments.length !== segments.length) {
      continue;
    }

    const params: Record<string, string> = {};
    let literals = 0;
    let matched = true;

    for (let index = 0; index < segments.length; index += 1) {
      const expected = route.segments[index];
      const actual = segments[index];

      if (expected.startsWith(":")) {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } else if (expected === actual) {
        literals += 1;
      } else {
        matched = false;
        break;
      }
    }

    if (matched && (best === null || literals > best.literals)) {
      best = { match: { key: route.key, params }, literals };
    }
  }

  return best?.match ?? null;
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
  private readonly faults = new Map<RouteKey, ArmedFault[]>();
  private recorded: RecordedRequest[] = [];

  constructor() {
    this.stripe = new StripeFake();
    this.routes = compileRoutes(Object.keys(this.stripe.routes) as RouteKey[]);
    this.server = createServer((message, response) => {
      void this.dispatch(message, response).catch(() => {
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

  reset(): void {
    this.stripe.reset();
    this.faults.clear();
    this.recorded = [];
  }

  failNext(route: RouteKey, options: FaultOptions = {}): void {
    const queue = this.faults.get(route) ?? [];
    const times = options.times ?? 1;
    for (let index = 0; index < times; index += 1) {
      queue.push({ skip: 0, status: options.status ?? 500 });
    }
    this.faults.set(route, queue);
  }

  failNth(route: RouteKey, nth: number, options: FaultOptions = {}): void {
    const queue = this.faults.get(route) ?? [];
    queue.push({ skip: nth - 1, status: options.status ?? 500 });
    this.faults.set(route, queue);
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

    if (url.pathname.startsWith("/__control/")) {
      send(response, this.control(method, url, rawBody));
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
    let json: unknown = null;
    if (isJson && rawBody.length > 0) {
      try {
        json = JSON.parse(rawBody) as unknown;
      } catch {
        json = null;
      }
    }

    const headers: Record<string, string | undefined> = {};
    for (const [name, value] of Object.entries(message.headers)) {
      headers[name] = Array.isArray(value) ? value[0] : value;
    }

    const request: FakeRequest = {
      method,
      path: url.pathname,
      params: match.params,
      input,
      json,
      rawBody,
      headers,
    };

    const fault = this.takeFault(match.key);
    const reply =
      fault !== null
        ? this.stripe.errorEnvelope(
            fault.status,
            `Injected failure for ${match.key}.`,
          )
        : (this.stripe.authenticate(request) ??
          this.stripe.routes[match.key]?.(request) ??
          this.stripe.errorEnvelope(500, `No handler for ${match.key}.`));

    this.recorded.push({
      route: match.key,
      method,
      path: url.pathname,
      input,
      json,
      stripeAccount: headers["stripe-account"] ?? null,
      status: reply.status,
      injectedFailure: fault !== null,
      at: Date.now(),
    });

    send(response, reply);
  }

  private control(method: string, url: URL, rawBody: string): FakeReply {
    let body: Record<string, unknown> = {};
    if (rawBody.length > 0) {
      try {
        const parsed = JSON.parse(rawBody) as unknown;
        body = isRecord(parsed) ? parsed : {};
      } catch {
        return { status: 400, body: { error: "Invalid JSON body." } };
      }
    }

    const action = url.pathname.slice("/__control/".length);
    const handler = this.controlActions()[`${method} ${action}`];

    return handler === undefined
      ? { status: 404, body: { error: `Unknown control action: ${action}.` } }
      : handler(body, url);
  }

  private controlActions(): Record<
    string,
    (body: Record<string, unknown>, url: URL) => FakeReply
  > {
    return {
      "POST reset": () => {
        this.reset();
        return { status: 200, body: { ok: true } };
      },
      "POST fault": (body) => {
        const route = body.route as RouteKey | undefined;
        if (typeof route !== "string") {
          return { status: 400, body: { error: "Missing route." } };
        }
        const options: FaultOptions = {
          status: typeof body.status === "number" ? body.status : undefined,
          times: typeof body.times === "number" ? body.times : undefined,
        };
        if (typeof body.nth === "number") {
          this.failNth(route, body.nth, options);
        } else {
          this.failNext(route, options);
        }
        return { status: 200, body: { ok: true } };
      },
      "GET requests": (_body, url) => {
        const route = url.searchParams.get("route");
        return {
          status: 200,
          body: {
            requests: this.requests(
              route === null ? undefined : (route as RouteKey),
            ),
          },
        };
      },
      "POST seed/customer": (body) => ({
        status: 200,
        body: { id: this.stripe.seedCustomer(body as StripeCustomerSeed) },
      }),
      "POST seed/account": (body) => ({
        status: 200,
        body: {
          id: this.stripe.seedConnectAccount(body as ConnectAccountSeed),
        },
      }),
      "POST account-verified": (body) => {
        const id = typeof body.id === "string" ? body.id : "";
        const found = this.stripe.setAccountVerified(
          id,
          body.verified !== false,
        );
        return found
          ? { status: 200, body: { ok: true } }
          : { status: 404, body: { error: `No such account: ${id}.` } };
      },
      "POST pay-invoice": (body) => {
        const invoice = typeof body.invoice === "string" ? body.invoice : "";
        const options = isRecord(body.options)
          ? (body.options as PayInvoiceOptions)
          : {};
        const refs = this.stripe.payInvoice(invoice, options);
        return refs === null
          ? { status: 404, body: { error: `No such invoice: ${invoice}.` } }
          : { status: 200, body: refs };
      },
      "POST balance": (body) => {
        if (!Array.isArray(body.available)) {
          return { status: 400, body: { error: "Missing available." } };
        }
        this.stripe.setBalance(body.available as BalanceAmount[]);
        return { status: 200, body: { ok: true } };
      },
    };
  }
}

export async function startFakeServices(port: number): Promise<FakeServices> {
  const services = new FakeServices();
  await services.start(port);
  return services;
}
