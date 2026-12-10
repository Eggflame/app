import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dueDateFor } from "./payment-terms";

const RUNS = { numRuns: 300 };
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const now = fc.date({
  min: new Date("2020-01-01T00:00:00.000Z"),
  max: new Date("2040-12-31T23:59:59.999Z"),
  noInvalidDate: true,
});
const terms = fc.integer({ min: 0, max: 365 });
const campaign = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  fc.record({
    paymentTermsDays: fc.oneof(
      terms,
      fc.constant(null),
      fc.constant(undefined),
    ),
  }),
);
const brand = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  fc.record({ paymentTerms: fc.oneof(terms, fc.constant(null)) }),
);

function termsDaysOf(
  campaignTerms: { paymentTermsDays?: number | null } | null | undefined,
  brandTerms: { paymentTerms: number | null } | null | undefined,
) {
  if (typeof campaignTerms?.paymentTermsDays === "number") {
    return campaignTerms.paymentTermsDays;
  }
  if (typeof brandTerms?.paymentTerms === "number") {
    return brandTerms.paymentTerms;
  }
  return 30;
}

function sameWallClockExists(at: Date, days: number) {
  const probe = new Date(
    at.getFullYear(),
    at.getMonth(),
    at.getDate() + days,
    at.getHours(),
    at.getMinutes(),
    at.getSeconds(),
    at.getMilliseconds(),
  );
  return (
    probe.getHours() === at.getHours() && probe.getMinutes() === at.getMinutes()
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("invoice due date", () => {
  it("is the payment-terms number of calendar days after the moment it is computed, exactly that many 24-hour days in UTC", () => {
    fc.assert(
      fc.property(now, campaign, brand, (at, campaignTerms, brandTerms) => {
        const days = termsDaysOf(campaignTerms, brandTerms);
        fc.pre(sameWallClockExists(at, days));
        vi.setSystemTime(at);

        const due = dueDateFor(campaignTerms, brandTerms);

        const offsetShiftMs =
          (due.getTimezoneOffset() - at.getTimezoneOffset()) * MINUTE_MS;
        expect(due.getTime() - at.getTime()).toBe(
          days * DAY_MS + offsetShiftMs,
        );
      }),
      RUNS,
    );
  });
});
