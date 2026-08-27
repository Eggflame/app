import { addDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dueDateForBrand } from "./payment-terms";

const NOW = new Date("2026-08-27T09:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("dueDateForBrand", () => {
  it("adds the brand's payment terms to today", () => {
    expect(dueDateForBrand({ paymentTerms: 14 })).toEqual(addDays(NOW, 14));
  });

  it("falls back to 30 days when the brand has no terms or is missing", () => {
    expect(dueDateForBrand({ paymentTerms: null })).toEqual(addDays(NOW, 30));
    expect(dueDateForBrand(null)).toEqual(addDays(NOW, 30));
  });
});
