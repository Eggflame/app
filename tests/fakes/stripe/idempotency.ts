import type { RouteKey } from "../routes";
import type {
  FakeHandler,
  FakeReply,
  FakeRequest,
  RouteHandlers,
} from "../service";
import { stripeError } from "./shared";

export interface IdempotentOutcome {
  fingerprint: string;
  reply: FakeReply;
}

function fingerprint(request: FakeRequest): string {
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(sorted);
    }
    if (typeof value === "object" && value !== null) {
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => [key, sorted(entry)]),
      );
    }
    return value;
  };
  return JSON.stringify(
    sorted({
      params: request.params,
      input: request.input,
      json: request.json,
    }),
  );
}

/** Stores `reply` as the outcome of the request's idempotency key, if it has one. */
export function keepReply(
  kept: Map<string, IdempotentOutcome>,
  request: FakeRequest,
  reply: FakeReply,
): void {
  const key = request.headers["idempotency-key"];
  if (key) {
    kept.set(key, { fingerprint: fingerprint(request), reply });
  }
}

/**
 * Stripe keeps the reply of a request that started executing under its
 * idempotency key, replays it for the same parameters and refuses the key with
 * other parameters. The v2 API keeps only a success: it runs a failed request
 * again (`keepFailures: false`).
 */
export function idempotently(
  kept: Map<string, IdempotentOutcome>,
  request: FakeRequest,
  execute: () => FakeReply,
  { keepFailures = true }: { keepFailures?: boolean } = {},
): FakeReply {
  const key = request.headers["idempotency-key"];
  if (!key) {
    return execute();
  }

  const requested = fingerprint(request);
  const outcome = kept.get(key);
  if (outcome === undefined) {
    const reply = execute();
    if (keepFailures || reply.status < 400) {
      kept.set(key, { fingerprint: requested, reply });
    }
    return reply;
  }

  if (outcome.fingerprint !== requested) {
    return stripeError(
      400,
      "idempotency_error",
      `Keys for idempotent requests can only be used with the same parameters they were first used with. Try using a key other than '${key}' if you meant to execute a different request.`,
    );
  }

  return {
    ...outcome.reply,
    headers: { ...outcome.reply.headers, "idempotent-replayed": "true" },
  };
}

/** Every POST route of a table keeps and replays its idempotency keys. */
export function idempotentPosts<Key extends RouteKey>(
  kept: Map<string, IdempotentOutcome>,
  routes: RouteHandlers<Key>,
  options: { keepFailures?: boolean } = {},
): RouteHandlers<Key> {
  return Object.fromEntries(
    Object.entries<FakeHandler>(routes).map(([route, handler]) => [
      route,
      route.startsWith("POST ")
        ? (request: FakeRequest) =>
            idempotently(kept, request, () => handler(request), options)
        : handler,
    ]),
  ) as RouteHandlers<Key>;
}
