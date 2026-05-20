import { describe, expect, it } from "vitest";
import {
  distributePlatformFeeAcrossPayouts,
  proportionalEurSplit,
} from "./transfer-math";

describe("proportionalEurSplit", () => {
  it("EUR-brand passthrough: eurReceived == brandTotal collapses to identity", () => {
    expect(
      proportionalEurSplit({
        eurReceivedCents: 10_000,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 3_333,
      }),
    ).toBe(3_333);
  });

  it("non-EUR brand, single line item: returns the full EUR amount", () => {
    // USD-brand invoice: 100.00 USD totalled, Stripe credited 92.00 EUR.
    // One line item == full invoice.
    expect(
      proportionalEurSplit({
        eurReceivedCents: 9_200,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 10_000,
      }),
    ).toBe(9_200);
  });

  it("non-EUR brand, multi-line: splits proportionally with per-item rounding", () => {
    // 100.00 USD invoice → 92.00 EUR credited.
    // Three line items: 33.33, 33.33, 33.34 USD.
    // Splits: round(9200*3333/10000)=3066, round(9200*3333/10000)=3066, round(9200*3334/10000)=3067
    expect(
      proportionalEurSplit({
        eurReceivedCents: 9_200,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 3_333,
      }),
    ).toBe(3_066);
    expect(
      proportionalEurSplit({
        eurReceivedCents: 9_200,
        brandInvoiceTotalCents: 10_000,
        lineItemBrandAmountCents: 3_334,
      }),
    ).toBe(3_067);
  });

  it("rounds half values consistently with Math.round", () => {
    // 1 / 2 = 0.5 → Math.round → 1 (half rounds up for positives)
    expect(
      proportionalEurSplit({
        eurReceivedCents: 1,
        brandInvoiceTotalCents: 2,
        lineItemBrandAmountCents: 1,
      }),
    ).toBe(1);
  });

  it("rounding drift across line items is bounded by Stripe's EUR cap", () => {
    // 100.00 USD → 92.01 EUR. Three equal line items would each round to
    // 3067 (Math.round(9201/3)=3067), summing to 9201 → exact in this case.
    // The realised-margin residual is what remains on the platform; we
    // never over-distribute beyond what Stripe credited.
    const eur = 9_201;
    const total = 9_999;
    const a = proportionalEurSplit({
      eurReceivedCents: eur,
      brandInvoiceTotalCents: total,
      lineItemBrandAmountCents: 3_333,
    });
    const b = proportionalEurSplit({
      eurReceivedCents: eur,
      brandInvoiceTotalCents: total,
      lineItemBrandAmountCents: 3_333,
    });
    const c = proportionalEurSplit({
      eurReceivedCents: eur,
      brandInvoiceTotalCents: total,
      lineItemBrandAmountCents: 3_333,
    });
    // Per-item rounding: each is round(9201*3333/9999) = round(3066.99...) = 3067
    expect([a, b, c]).toEqual([3_067, 3_067, 3_067]);
    // Sum 9201 — equals the EUR received (rounded exactly here).
    expect(a + b + c).toBe(9_201);
  });

  it("throws on invalid inputs", () => {
    expect(() =>
      proportionalEurSplit({
        eurReceivedCents: 100,
        brandInvoiceTotalCents: 0,
        lineItemBrandAmountCents: 50,
      }),
    ).toThrow();
    expect(() =>
      proportionalEurSplit({
        eurReceivedCents: Number.NaN,
        brandInvoiceTotalCents: 100,
        lineItemBrandAmountCents: 50,
      }),
    ).toThrow();
    expect(() =>
      proportionalEurSplit({
        eurReceivedCents: 100,
        brandInvoiceTotalCents: 100,
        lineItemBrandAmountCents: -1,
      }),
    ).toThrow();
  });
});

describe("distributePlatformFeeAcrossPayouts", () => {
  it("returns all-zeros when the campaign has no platform fee", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [10000, 20000],
        campaignPlatformFeeAmount: 0,
      }),
    ).toEqual([0, 0]);
  });

  it("splits proportionally across equal payouts", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [10000, 10000],
        campaignPlatformFeeAmount: 2000,
      }),
    ).toEqual([1000, 1000]);
  });

  it("splits proportionally across unequal payouts", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [30000, 10000],
        campaignPlatformFeeAmount: 4000,
      }),
    ).toEqual([3000, 1000]);
  });

  it("the last payout absorbs the rounding residual so the sum is exact", () => {
    const out = distributePlatformFeeAcrossPayouts({
      payoutLineItemAmounts: [100, 100, 100],
      campaignPlatformFeeAmount: 100,
    });
    expect(out.reduce((s, n) => s + n, 0)).toBe(100);
    expect(out).toEqual([33, 33, 34]);
  });

  it("is safe when payouts all sum to zero (no division by zero)", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [0, 0],
        campaignPlatformFeeAmount: 500,
      }),
    ).toEqual([0, 0]);
  });
});
