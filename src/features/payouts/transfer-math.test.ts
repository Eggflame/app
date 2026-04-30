import { describe, expect, it } from "vitest";
import {
  brandCentsToEurCents,
  eurCentsToCreatorCents,
  realisedEurMargin,
  sumLineItemsToEurCents,
} from "./transfer-math";

describe("brandCentsToEurCents", () => {
  it("passes EUR amounts through without touching the rate", () => {
    expect(brandCentsToEurCents(12_345, "EUR", 0)).toBe(12_345);
    expect(brandCentsToEurCents(12_345, "eur", Number.NaN)).toBe(12_345);
  });

  it("converts non-EUR brand currency using Math.round", () => {
    // 10_000 cents (= 100.00 USD) at 0.92 → 92.00 EUR
    expect(brandCentsToEurCents(10_000, "USD", 0.92)).toBe(9_200);
    // 12_345 USD cents at 0.9275 = 11450.0... → rounds to 11_450
    expect(brandCentsToEurCents(12_345, "USD", 0.9275)).toBe(11_450);
  });

  it("rounds half values consistently with Math.round (banker-agnostic)", () => {
    // 1 USD-cent at 0.005 = 0.005 → Math.round → 0
    expect(brandCentsToEurCents(1, "USD", 0.005)).toBe(0);
    // 1 USD-cent at 0.5 = 0.5 → Math.round → 1 (half rounds up for positives)
    expect(brandCentsToEurCents(1, "USD", 0.5)).toBe(1);
  });

  it("throws on non-positive or non-finite rates for non-EUR currencies", () => {
    expect(() => brandCentsToEurCents(100, "USD", 0)).toThrow();
    expect(() => brandCentsToEurCents(100, "USD", -0.1)).toThrow();
    expect(() => brandCentsToEurCents(100, "USD", Number.NaN)).toThrow();
  });
});

describe("eurCentsToCreatorCents", () => {
  it("passes through when creator is EUR", () => {
    expect(eurCentsToCreatorCents(9_200, "EUR", 0)).toBe(9_200);
  });

  it("converts EUR → creator currency", () => {
    // 9_200 EUR-cents at 1.08 → 9936
    expect(eurCentsToCreatorCents(9_200, "USD", 1.08)).toBe(9_936);
  });
});

describe("sumLineItemsToEurCents", () => {
  it("sums multiple line items with per-item rounding", () => {
    // Per-item rounding can drift from a single bulk conversion — that
    // drift is intentional per the PRD (it feeds the FX-correction line).
    const lineItems = [{ amount: 333 }, { amount: 333 }, { amount: 334 }];
    // Single bulk: 1000 * 0.9275 = 927.5 → 928
    // Per-item: 309 + 309 + 310 = 928 (matches in this case)
    expect(sumLineItemsToEurCents(lineItems, "USD", 0.9275)).toBe(928);
  });

  it("EUR pass-through preserves exact line-item sum (no rounding loss)", () => {
    const lineItems = [{ amount: 1234 }, { amount: 5678 }, { amount: 9012 }];
    expect(sumLineItemsToEurCents(lineItems, "EUR", 1)).toBe(
      1234 + 5678 + 9012,
    );
  });

  it("returns 0 for an empty line-item list", () => {
    expect(sumLineItemsToEurCents([], "USD", 0.92)).toBe(0);
  });
});

describe("realisedEurMargin", () => {
  it("equals inbound minus the sum of transfers", () => {
    expect(
      realisedEurMargin({
        inboundEurFromBrand: 10_000,
        creatorTransfersEur: [4_500, 4_500],
      }),
    ).toBe(1_000);
  });

  it("is negative when FX rounding cost more than the platform fee", () => {
    expect(
      realisedEurMargin({
        inboundEurFromBrand: 9_000,
        creatorTransfersEur: [4_500, 4_501],
      }),
    ).toBe(-1);
  });
});
