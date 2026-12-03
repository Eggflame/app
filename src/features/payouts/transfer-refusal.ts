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
