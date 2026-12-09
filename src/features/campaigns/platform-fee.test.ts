import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { major } from "@/test/helpers";
import {
  percentFromText,
  platformFeeAmountAfterPercentChange,
  platformFeeCents,
  platformFeeFieldsDisabled,
  platformFeeFromPercent,
  withPlatformFeeFromPercent,
} from "./platform-fee";
import type { UpdateCampaignInput } from "./schema";

describe("platformFeeFromPercent", () => {
  it("rounds to the nearest cent", () => {
    expect(platformFeeFromPercent(asCents(10_001), 25)).toBe(2_500);
    expect(platformFeeFromPercent(asCents(10_002), 25)).toBe(2_501);
    expect(platformFeeFromPercent(asCents(333), 12.5)).toBe(42);
  });

  it.each([
    [35_000, 5.27, 1_845],
    [5_000, 1.15, 58],
    [5_000, 8.03, 402],
    [1_000, 1.45, 15],
    [50, 1, 1],
  ])(
    "rounds the half-cent tie of %i at %s%% up to %i",
    (subtotal, percent, expected) => {
      expect(platformFeeFromPercent(asCents(subtotal), percent)).toBe(expected);
    },
  );

  it("returns 0 for an empty subtotal or a 0% fee", () => {
    expect(platformFeeFromPercent(asCents(0), 25)).toBe(0);
    expect(platformFeeFromPercent(asCents(50_000), 0)).toBe(0);
  });
});

describe("platformFeeCents", () => {
  it("computes the fee from the percentage when one is set", () => {
    expect(
      platformFeeCents({
        subtotalCents: asCents(40_000),
        platformFeePercent: 25,
        platformFeeAmount: asCents(1),
      }),
    ).toBe(10_000);
  });

  it("uses the fixed amount when the percentage is null", () => {
    expect(
      platformFeeCents({
        subtotalCents: asCents(40_000),
        platformFeePercent: null,
        platformFeeAmount: asCents(1_500),
      }),
    ).toBe(1_500);
  });
});

describe("withPlatformFeeFromPercent", () => {
  it("replaces the submitted amount with the percentage of the line items", () => {
    const result = withPlatformFeeFromPercent({
      platformFeePercent: 25,
      platformFeeAmount: major(999),
      lineItems: [{ amount: major(100) }, { amount: major(50.5) }],
    });
    expect(result.platformFeeAmount).toBe(37.63);
  });

  it("uses the fallback subtotal when no line items are submitted", () => {
    const result = withPlatformFeeFromPercent(
      { platformFeePercent: 10, platformFeeAmount: major(0) },
      { platformFeePercent: null, subtotalCents: asCents(20_000) },
    );
    expect(result.platformFeeAmount).toBe(20);
  });

  it("uses the stored percentage when the request leaves it out", () => {
    const result = withPlatformFeeFromPercent<UpdateCampaignInput>(
      { lineItems: [{ creatorId: "crt_1", amount: major(400) }] },
      { platformFeePercent: 25, subtotalCents: asCents(10_000) },
    );
    expect(result.platformFeeAmount).toBe(100);
    expect(result).not.toHaveProperty("platformFeePercent");
  });

  it("keeps fixed mode when the request sets the percentage to null", () => {
    const data = {
      platformFeePercent: null,
      platformFeeAmount: major(12.5),
      lineItems: [{ amount: major(400) }],
    };
    expect(
      withPlatformFeeFromPercent(data, {
        platformFeePercent: 25,
        subtotalCents: asCents(10_000),
      }),
    ).toBe(data);
  });

  it("leaves a request that does not touch the fee untouched", () => {
    const data: UpdateCampaignInput = { name: "Renamed" };
    expect(
      withPlatformFeeFromPercent(data, {
        platformFeePercent: 25,
        subtotalCents: asCents(10_000),
      }),
    ).toBe(data);
  });

  it("leaves a fixed amount untouched", () => {
    const data = {
      platformFeePercent: null,
      platformFeeAmount: major(12.5),
      lineItems: [{ amount: major(100) }],
    };
    expect(withPlatformFeeFromPercent(data)).toBe(data);
  });
});

describe("percentFromText", () => {
  it.each([
    ["25", 25],
    ["12.5", 12.5],
    ["33.33", 33.33],
    ["100", 100],
    ["100.00", 100],
    ["", 0],
    [".", 0],
  ])("parses %j as %s", (text, expected) => {
    expect(percentFromText(text)).toBe(expected);
  });

  it.each(["100.01", "101", "999", "1000", "12.345", "abc", "-5"])(
    "rejects %j",
    (text) => {
      expect(percentFromText(text)).toBeNull();
    },
  );
});

describe("platformFeeFieldsDisabled", () => {
  it("locks the amount while a percentage is set", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: 25,
        amountCents: asCents(10_000),
      }),
    ).toEqual({ percent: false, amount: true });
  });

  it("locks the amount for a 0% fee", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: 0,
        amountCents: asCents(0),
      }),
    ).toEqual({ percent: false, amount: true });
  });

  it("locks the percentage while a fixed amount is set", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: null,
        amountCents: asCents(4_000),
      }),
    ).toEqual({ percent: true, amount: false });
  });

  it("enables both fields when both are empty", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: null,
        amountCents: asCents(0),
      }),
    ).toEqual({ percent: false, amount: false });
  });
});

describe("platformFeeAmountAfterPercentChange", () => {
  it("empties the amount when the percentage is cleared", () => {
    expect(platformFeeAmountAfterPercentChange(null, asCents(5_000))).toBe(0);
  });
});
