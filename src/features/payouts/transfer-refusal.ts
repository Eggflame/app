import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

const REFUSAL_STATUSES = new Set([400, 402, 403, 404]);
const REFUSAL_TYPES = new Set([
  "StripeInvalidRequestError",
  "StripeCardError",
  "StripePermissionError",
]);

/**
 * Stripe stored a refusal under the idempotency key and created no Transfer.
 * Anything else may have created one, so the retry must reach the same key.
 * See docs/domain/billing.md § Release flow.
 */
export function isDeterministicRefusal(error: {
  type: string;
  code?: string;
  statusCode?: number;
}): boolean {
  return (
    error.statusCode !== undefined &&
    REFUSAL_STATUSES.has(error.statusCode) &&
    REFUSAL_TYPES.has(error.type) &&
    error.code !== "idempotency_error" &&
    error.code !== "idempotency_key_in_use"
  );
}

export function transferIdempotencyKey(
  payoutId: string,
  refusals: number,
): string {
  return stripeIdempotencyKey("payout", payoutId, {
    step: refusals > 0 ? `retry-${refusals}` : undefined,
  });
}

/**
 * Stripe stores a 5xx under the idempotency key and replays it until the key
 * expires, so a retry on that key cannot succeed before then.
 * See docs/domain/billing.md § Release flow.
 */
export function isReplayedServerError(error: {
  statusCode?: number;
  headers?: Record<string, string | undefined>;
}): boolean {
  return (
    error.statusCode !== undefined &&
    error.statusCode >= 500 &&
    error.headers?.["idempotent-replayed"] === "true"
  );
}

const IDEMPOTENCY_KEY_KEPT_MS = 24 * 60 * 60 * 1000;

export function transferKeyExpiresAfter({
  keyUsedAt,
  attemptedAt,
  refusals,
  now,
}: {
  keyUsedAt: Date | null;
  attemptedAt: Date | null;
  refusals: number;
  now: Date;
}): Date {
  const firstUse = keyUsedAt ?? (refusals === 0 ? attemptedAt : null) ?? now;
  return new Date(firstUse.getTime() + IDEMPOTENCY_KEY_KEPT_MS);
}
