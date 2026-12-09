import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { distributePlatformFeeAcrossPayouts } from "./transfer-math";

describe("distributePlatformFeeAcrossPayouts", () => {
  it("returns all-zeros when the campaign has no platform fee", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [asCents(10000), asCents(20000)],
        campaignPlatformFeeAmount: asCents(0),
      }),
    ).toEqual([0, 0]);
  });

  it("splits proportionally across equal payouts", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [asCents(10000), asCents(10000)],
        campaignPlatformFeeAmount: asCents(2000),
      }),
    ).toEqual([1000, 1000]);
  });

  it("splits proportionally across unequal payouts", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [asCents(30000), asCents(10000)],
        campaignPlatformFeeAmount: asCents(4000),
      }),
    ).toEqual([3000, 1000]);
  });

  it("the last payout absorbs the rounding residual so the sum is exact", () => {
    const out = distributePlatformFeeAcrossPayouts({
      payoutLineItemAmounts: [asCents(100), asCents(100), asCents(100)],
      campaignPlatformFeeAmount: asCents(100),
    });
    expect(out.reduce((s, n) => s + n, 0)).toBe(100);
    expect(out).toEqual([33, 33, 34]);
  });

  it("is safe when payouts all sum to zero (no division by zero)", () => {
    expect(
      distributePlatformFeeAcrossPayouts({
        payoutLineItemAmounts: [asCents(0), asCents(0)],
        campaignPlatformFeeAmount: asCents(500),
      }),
    ).toEqual([0, 0]);
  });
});
