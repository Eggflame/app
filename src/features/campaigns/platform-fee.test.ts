import { describe, expect, it } from "vitest";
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
  it("takes the percentage of the subtotal", () => {
    expect(platformFeeFromPercent(100_000, 25)).toBe(25_000);
  });

  it("rounds to the nearest cent", () => {
    expect(platformFeeFromPercent(10_001, 25)).toBe(2_500);
    expect(platformFeeFromPercent(10_002, 25)).toBe(2_501);
    expect(platformFeeFromPercent(333, 12.5)).toBe(42);
  });

  it.each([
    [35_000, 5.27, 1_845],
    [5_000, 1.15, 58],
    [5_000, 8.03, 402],
    [1_000, 1.45, 15],
    [50, 1, 1],
  ])("rounds the half-cent tie of %i at %s%% up to %i", (subtotal, percent, expected) => {
    expect(platformFeeFromPercent(subtotal, percent)).toBe(expected);
  });

  it("returns 0 for an empty subtotal or a 0% fee", () => {
    expect(platformFeeFromPercent(0, 25)).toBe(0);
    expect(platformFeeFromPercent(50_000, 0)).toBe(0);
  });
});

describe("platformFeeCents", () => {
  it("computes the fee from the percentage when one is set", () => {
    expect(
      platformFeeCents({
        subtotalCents: 40_000,
        platformFeePercent: 25,
        platformFeeAmount: 1,
      }),
    ).toBe(10_000);
  });

  it("uses the fixed amount when the percentage is null", () => {
    expect(
      platformFeeCents({
        subtotalCents: 40_000,
        platformFeePercent: null,
        platformFeeAmount: 1_500,
      }),
    ).toBe(1_500);
  });
});

describe("withPlatformFeeFromPercent", () => {
  it("replaces the submitted amount with the percentage of the line items", () => {
    const result = withPlatformFeeFromPercent({
      platformFeePercent: 25,
      platformFeeAmount: 999,
      lineItems: [{ amount: 100 }, { amount: 50.5 }],
    });
    expect(result.platformFeeAmount).toBe(37.63);
  });

  it("uses the fallback subtotal when no line items are submitted", () => {
    const result = withPlatformFeeFromPercent(
      { platformFeePercent: 10, platformFeeAmount: 0 },
      { platformFeePercent: null, subtotalCents: 20_000 },
    );
    expect(result.platformFeeAmount).toBe(20);
  });

  it("uses the stored percentage when the request leaves it out", () => {
    const result = withPlatformFeeFromPercent<UpdateCampaignInput>(
      { lineItems: [{ creatorId: "crt_1", amount: 400 }] },
      { platformFeePercent: 25, subtotalCents: 10_000 },
    );
    expect(result.platformFeeAmount).toBe(100);
    expect(result).not.toHaveProperty("platformFeePercent");
  });

  it("keeps fixed mode when the request sets the percentage to null", () => {
    const data = {
      platformFeePercent: null,
      platformFeeAmount: 12.5,
      lineItems: [{ amount: 400 }],
    };
    expect(
      withPlatformFeeFromPercent(data, {
        platformFeePercent: 25,
        subtotalCents: 10_000,
      }),
    ).toBe(data);
  });

  it("leaves a request that does not touch the fee untouched", () => {
    const data: UpdateCampaignInput = { name: "Renamed" };
    expect(
      withPlatformFeeFromPercent(data, {
        platformFeePercent: 25,
        subtotalCents: 10_000,
      }),
    ).toBe(data);
  });

  it("leaves a fixed amount untouched", () => {
    const data = {
      platformFeePercent: null,
      platformFeeAmount: 12.5,
      lineItems: [{ amount: 100 }],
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

  it.each([
    "100.01",
    "101",
    "999",
    "1000",
    "12.345",
    "abc",
    "-5",
  ])("rejects %j", (text) => {
    expect(percentFromText(text)).toBeNull();
  });
});

describe("platformFeeFieldsDisabled", () => {
  it("locks the amount while a percentage is set", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: 25,
        amountCents: 10_000,
        percentFocused: false,
      }),
    ).toEqual({ percent: false, amount: true });
  });

  it("locks the amount for a 0% fee", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: 0,
        amountCents: 0,
        percentFocused: true,
      }),
    ).toEqual({ percent: false, amount: true });
  });

  it("locks the percentage while a fixed amount is set", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: null,
        amountCents: 4_000,
        percentFocused: false,
      }),
    ).toEqual({ percent: true, amount: false });
  });

  it("keeps a just-cleared percentage editable until focus leaves it", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: null,
        amountCents: 4_000,
        percentFocused: true,
      }),
    ).toEqual({ percent: false, amount: false });
  });

  it("enables both fields when both are empty", () => {
    expect(
      platformFeeFieldsDisabled({
        percent: null,
        amountCents: 0,
        percentFocused: false,
      }),
    ).toEqual({ percent: false, amount: false });
  });
});

describe("platformFeeAmountAfterPercentChange", () => {
  it("empties the amount when the percentage is cleared", () => {
    expect(platformFeeAmountAfterPercentChange(null, 5_000)).toBe(0);
  });

  it("keeps the computed amount while a percentage is set", () => {
    expect(platformFeeAmountAfterPercentChange(25, 5_000)).toBe(5_000);
  });
});
