import { addDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dueDateFor,
  paymentTermsDaysFor,
  paymentTermsOverrideFrom,
} from "./payment-terms";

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
});

describe("paymentTermsOverrideFrom", () => {
  it("maps an empty field to no override", () => {
    expect(paymentTermsOverrideFrom("")).toBeNull();
    expect(paymentTermsOverrideFrom("  ")).toBeNull();
  });

  it("maps a typed value to an override", () => {
    expect(paymentTermsOverrideFrom("21")).toBe(21);
  });

  it("keeps a typed zero as an override", () => {
    expect(paymentTermsOverrideFrom("0")).toBe(0);
  });

  it("lets an empty field fall back to the brand's terms", () => {
    expect(
      paymentTermsDaysFor(
        { paymentTermsDays: paymentTermsOverrideFrom("") },
        { paymentTerms: 60 },
      ),
    ).toBe(60);
  });

  it("keeps an override that equals the brand's terms", () => {
    expect(paymentTermsOverrideFrom("60")).toBe(60);
  });
});
