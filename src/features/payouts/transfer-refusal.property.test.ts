import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";
import {
  isDeterministicRefusal,
  isReplayedServerError,
  transferIdempotencyKey,
  transferKeyExpiresAfter,
} from "./transfer-refusal";

const payoutId = fc.stringMatching(/^[0-9a-f]{24}$/);
const refusals = fc.nat({ max: 1_000 });

const REFUSAL_TYPES = [
  "StripeInvalidRequestError",
  "StripeCardError",
  "StripePermissionError",
] as const;
const OTHER_TYPES = [
  "StripeAPIError",
  "StripeConnectionError",
  "StripeRateLimitError",
  "StripeIdempotencyError",
  "StripeAuthenticationError",
  "StripeSignatureVerificationError",
] as const;
const IDEMPOTENCY_CODES = ["idempotency_error", "idempotency_key_in_use"];
const REFUSAL_STATUSES = [400, 402, 403, 404];

const code = fc.option(
  fc.oneof(
    fc.constantFrom(
      "balance_insufficient",
      "account_invalid",
      "resource_missing",
      "parameter_invalid_integer",
      "transfers_not_allowed",
      "insufficient_capabilities_for_transfer",
      "lock_timeout",
      ...IDEMPOTENCY_CODES,
    ),
    fc.string(),
  ),
  { nil: undefined },
);
const anyStatus = fc.option(
  fc.oneof(
    fc.constantFrom(400, 401, 402, 403, 404, 409, 429, 500, 502, 503, 504),
    fc.integer({ min: 100, max: 599 }),
  ),
  { nil: undefined },
);
const anyType = fc.oneof(
  fc.constantFrom(...REFUSAL_TYPES, ...OTHER_TYPES),
  fc.string(),
);

describe("transferIdempotencyKey", () => {
  it("is the bare payout key until Stripe has refused once", () => {
    fc.assert(
      fc.property(payoutId, (id) => {
        expect(transferIdempotencyKey(id, 0)).toBe(
          stripeIdempotencyKey("payout", id),
        );
      }),
      { numRuns: 200 },
    );
  });

  it("is the same key for the same payout and refusal count", () => {
    fc.assert(
      fc.property(payoutId, refusals, (id, count) => {
        expect(transferIdempotencyKey(id, count)).toBe(
          transferIdempotencyKey(id, count),
        );
      }),
      { numRuns: 200 },
    );
  });

  it("is a different key for every other payout or refusal count", () => {
    fc.assert(
      fc.property(
        payoutId.chain((idA) =>
          fc.tuple(
            fc.constant(idA),
            refusals,
            fc.oneof(fc.constant(idA), payoutId),
            refusals,
          ),
        ),
        ([idA, countA, idB, countB]) => {
          const same = idA === idB && countA === countB;
          expect(
            transferIdempotencyKey(idA, countA) ===
              transferIdempotencyKey(idB, countB),
          ).toBe(same);
        },
      ),
      {
        numRuns: 300,
        examples: [
          [["0".repeat(24), 0, "0".repeat(24), 1]],
          [["0".repeat(24), 1, "0".repeat(24), 2]],
        ],
      },
    );
  });
});

describe("isDeterministicRefusal", () => {
  it("treats every 400, 402, 403 or 404 of a refusal type as final, whatever its code", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...REFUSAL_TYPES),
        fc.constantFrom(...REFUSAL_STATUSES),
        code.filter((value) => !IDEMPOTENCY_CODES.includes(value ?? "")),
        (type, statusCode, errorCode) => {
          expect(
            isDeterministicRefusal({ type, statusCode, code: errorCode }),
          ).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("retries on the same key after a 5xx, 429, 409, timeout, idempotency error or any other type", () => {
    const retried = fc.oneof(
      fc.record({
        type: anyType,
        statusCode: fc.integer({ min: 500, max: 599 }),
        code,
      }),
      fc.record({
        type: anyType,
        statusCode: fc.constantFrom(409, 429),
        code,
      }),
      fc.record({ type: anyType, statusCode: fc.constant(undefined), code }),
      fc.record({
        type: anyType,
        statusCode: anyStatus,
        code: fc.constantFrom(...IDEMPOTENCY_CODES),
      }),
      fc.record({
        type: fc.constantFrom(...OTHER_TYPES),
        statusCode: anyStatus,
        code,
      }),
    );
    fc.assert(
      fc.property(retried, (error) => {
        expect(isDeterministicRefusal(error)).toBe(false);
      }),
      { numRuns: 300 },
    );
  });

  it("is final only for a refusal type with a 400, 402, 403 or 404 and no idempotency code", () => {
    fc.assert(
      fc.property(
        fc.record({ type: anyType, statusCode: anyStatus, code }),
        (error) => {
          if (!isDeterministicRefusal(error)) return;
          expect(REFUSAL_TYPES).toContain(error.type);
          expect(REFUSAL_STATUSES).toContain(error.statusCode);
          expect(IDEMPOTENCY_CODES).not.toContain(error.code);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("isReplayedServerError", () => {
  it("is true only for a 5xx that Stripe replayed from the key", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 599 }),
        fc.option(fc.constantFrom("true", "false"), { nil: undefined }),
        (statusCode, replayed) => {
          expect(
            isReplayedServerError({
              statusCode,
              headers: { "idempotent-replayed": replayed },
            }),
          ).toBe(statusCode >= 500 && replayed === "true");
        },
      ),
    );
  });

  it("is false without a status or headers", () => {
    expect(isReplayedServerError({})).toBe(false);
    expect(isReplayedServerError({ statusCode: 500 })).toBe(false);
  });
});

describe("transferKeyExpiresAfter", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const at = (ms: number) => new Date(Date.UTC(2026, 0, 1) + ms);

  it("is one day after the first use of the current key", () => {
    expect(
      transferKeyExpiresAfter({
        keyUsedAt: at(5_000),
        attemptedAt: at(0),
        refusals: 2,
        now: at(9_000),
      }),
    ).toEqual(at(5_000 + DAY_MS));
  });

  it("falls back to the first attempt only while the key never moved", () => {
    expect(
      transferKeyExpiresAfter({
        keyUsedAt: null,
        attemptedAt: at(0),
        refusals: 0,
        now: at(9_000),
      }),
    ).toEqual(at(DAY_MS));
    expect(
      transferKeyExpiresAfter({
        keyUsedAt: null,
        attemptedAt: at(0),
        refusals: 1,
        now: at(9_000),
      }),
    ).toEqual(at(9_000 + DAY_MS));
  });
});
