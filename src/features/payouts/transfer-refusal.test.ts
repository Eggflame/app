import { describe, expect, it } from "vitest";
import { isDeterministicRefusal } from "./transfer-refusal";

describe("isDeterministicRefusal", () => {
  it.each([
    ["StripeInvalidRequestError", 400],
    ["StripeInvalidRequestError", 404],
    ["StripeCardError", 402],
    ["StripePermissionError", 403],
  ])("treats a %s with status %i as a refusal", (type, statusCode) => {
    expect(isDeterministicRefusal({ type, statusCode })).toBe(true);
  });

  it.each([
    ["StripeAPIError", 500],
    ["StripeAPIError", 503],
    ["StripeRateLimitError", 429],
    ["StripeInvalidRequestError", 409],
    ["StripeConnectionError", undefined],
    ["StripeInvalidRequestError", undefined],
    ["StripeAuthenticationError", 401],
  ])("keeps the key for a %s with status %s", (type, statusCode) => {
    expect(isDeterministicRefusal({ type, statusCode })).toBe(false);
  });

  it.each([
    ["StripeIdempotencyError", "idempotency_error"],
    ["StripeInvalidRequestError", "idempotency_key_in_use"],
    ["StripeIdempotencyError", "idempotency_key_in_use"],
  ])("keeps the key for %s %s even with status 400", (type, code) => {
    expect(isDeterministicRefusal({ type, code, statusCode: 400 })).toBe(false);
  });
});
