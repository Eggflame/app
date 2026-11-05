import { addDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dueDateFor, paymentTermsDaysFor } from "./payment-terms";

const NOW = new Date("2026-08-27T09:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("paymentTermsDaysFor", () => {
  it("prefers the campaign's terms over the brand's", () => {
    expect(
      paymentTermsDaysFor({ paymentTermsDays: 7 }, { paymentTerms: 45 }),
    ).toBe(7);
  });

  it("keeps a zero-day campaign override", () => {
    expect(
      paymentTermsDaysFor({ paymentTermsDays: 0 }, { paymentTerms: 45 }),
    ).toBe(0);
  });

  it("falls back to the brand's terms when the campaign has none", () => {
    expect(
      paymentTermsDaysFor({ paymentTermsDays: null }, { paymentTerms: 45 }),
    ).toBe(45);
  });

  it("falls back to 30 days when neither has terms", () => {
    expect(
      paymentTermsDaysFor({ paymentTermsDays: null }, { paymentTerms: null }),
    ).toBe(30);
    expect(paymentTermsDaysFor(null, null)).toBe(30);
  });
});

describe("dueDateFor", () => {
  it("adds the campaign's terms to today", () => {
    expect(dueDateFor({ paymentTermsDays: 14 }, { paymentTerms: 45 })).toEqual(
      addDays(NOW, 14),
    );
  });

  it("adds the brand's terms when the campaign has none", () => {
    expect(
      dueDateFor({ paymentTermsDays: null }, { paymentTerms: 45 }),
    ).toEqual(addDays(NOW, 45));
  });

  it("falls back to 30 days when the brand has no terms or is missing", () => {
    expect(dueDateFor(null, { paymentTerms: null })).toEqual(addDays(NOW, 30));
    expect(dueDateFor(null, null)).toEqual(addDays(NOW, 30));
  });

  it("counts from a given start date", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(dueDateFor({ paymentTermsDays: 10 }, null, from)).toEqual(
      addDays(from, 10),
    );
  });
});
