import type { FormValue } from "./encoding";
import type { RouteKey } from "./routes";

/**
 * The contract between the server in `fake-services.ts` and the services it
 * hosts. The server owns transport, fault injection and traffic recording; a
 * service owns its routes, its authentication rule, its error envelope and its
 * state.
 */

/**
 * A request after the server has decoded it. `input` is the merged view of the
 * query string and the form-encoded request body (body wins), which is what the
 * Stripe v1 SDK effectively means by "parameters". v2 endpoints send JSON
 * bodies, which arrive parsed in `json`.
 */
export interface FakeRequest {
  method: string;
  /** Full request path, without the query string. */
  path: string;
  /** Values captured from the route pattern, for example `{ id: "cus_1" }`. */
  params: Record<string, string>;
  /** Merged query string and form body parameters. */
  input: Record<string, FormValue>;
  /** Parsed JSON body, for the v2 surface. */
  json: unknown;
  rawBody: string;
  /** Request headers, under their lower-cased names. */
  headers: Record<string, string | undefined>;
}

export interface FakeReply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export type FakeHandler = (request: FakeRequest) => FakeReply;

/**
 * A service's handlers, keyed by the route names in `routes.ts`. Spelling the
 * table this way makes the key the route definition: a service cannot serve a
 * path the assertion API has no name for, and a declared route left without a
 * handler is a compile error rather than a 404 at test time.
 */
export type RouteHandlers<Key extends RouteKey = RouteKey> = Readonly<
  Record<Key, FakeHandler>
>;

export interface FakeService {
  /** Short label, used when the server has to name the service in an error. */
  readonly name: string;
  /** The path prefixes its routes live under (Stripe spans `/v1` and `/v2`). */
  readonly prefixes: readonly string[];
  readonly routes: Partial<RouteHandlers>;
  /** The reply for an unauthenticated request, or null to let it through. */
  authenticate(request: FakeRequest): FakeReply | null;
  /**
   * This service's error shape, so the server can answer for it without
   * knowing which client is going to parse the result.
   */
  errorEnvelope(status: number, message: string): FakeReply;
  reset(): void;
}

/** Splits `"POST /v1/customers"` into its method and its path pattern. */
export function splitRouteKey(key: RouteKey): {
  method: string;
  pattern: string;
} {
  const separator = key.indexOf(" ");
  return { method: key.slice(0, separator), pattern: key.slice(separator + 1) };
}

/** The token in an `Authorization: Bearer <token>` header, or null. */
export function bearerToken(request: FakeRequest): string | null {
  const header = request.headers.authorization;
  const match =
    typeof header === "string" ? header.match(/^Bearer\s+(\S+)/) : null;
  return match ? match[1] : null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * One counter per id prefix. It belongs to the state it numbers, so dropping
 * that state restarts the sequence.
 */
export function createCounter(): (prefix: string) => number {
  const counts = new Map<string, number>();

  return (prefix) => {
    const next = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, next);
    return next;
  };
}
