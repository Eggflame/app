import { describe, expect, it } from "vitest";
import { isPayoutReleased, isTransferFullyReversed } from "./transfer-state";

describe("isTransferFullyReversed", () => {
  it.each([
    [50_000, 50_000, true],
    [50_000, 60_000, true],
    [50_000, 49_999, false],
    [50_000, 0, false],
    [50_000, null, false],
    [null, 50_000, false],
    [0, 0, false],
  ] as const)(
    "transfer %s with %s reversed is %s",
    (stripeTransferAmount, transferAmountReversed, expected) => {
      expect(
        isTransferFullyReversed({
          stripeTransferAmount,
          transferAmountReversed,
        }),
      ).toBe(expected);
    },
  );
});

describe("isPayoutReleased", () => {
  it("counts a payout with a live transfer as released", () => {
    expect(
      isPayoutReleased({
        stripeTransferId: "tr_1",
        stripeTransferAmount: 50_000,
        transferAmountReversed: null,
      }),
    ).toBe(true);
  });

  it("counts a partly reversed transfer as released", () => {
    expect(
      isPayoutReleased({
        stripeTransferId: "tr_1",
        stripeTransferAmount: 50_000,
        transferAmountReversed: 10_000,
      }),
    ).toBe(true);
  });

  it("does not count a fully reversed transfer as released", () => {
    expect(
      isPayoutReleased({
        stripeTransferId: "tr_1",
        stripeTransferAmount: 50_000,
        transferAmountReversed: 50_000,
      }),
    ).toBe(false);
  });

  it("does not count a payout without a transfer as released", () => {
    expect(
      isPayoutReleased({
        stripeTransferId: null,
        stripeTransferAmount: null,
        transferAmountReversed: null,
      }),
    ).toBe(false);
  });
});
