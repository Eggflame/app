import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import {
  countReleasedPayouts,
  isPayoutReleased,
  isTransferFullyReversed,
} from "./transfer-state";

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
          stripeTransferAmount: asCents(stripeTransferAmount),
          transferAmountReversed: asCents(transferAmountReversed),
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
        stripeTransferAmount: asCents(50_000),
        transferAmountReversed: null,
      }),
    ).toBe(true);
  });

  it("counts a partly reversed transfer as released", () => {
    expect(
      isPayoutReleased({
        stripeTransferId: "tr_1",
        stripeTransferAmount: asCents(50_000),
        transferAmountReversed: asCents(10_000),
      }),
    ).toBe(true);
  });

  it("does not count a fully reversed transfer as released", () => {
    expect(
      isPayoutReleased({
        stripeTransferId: "tr_1",
        stripeTransferAmount: asCents(50_000),
        transferAmountReversed: asCents(50_000),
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

describe("countReleasedPayouts", () => {
  const payout = (
    stripeTransferId: string | null,
    amount: number,
    amountReversed: number | null,
  ) => ({
    stripeTransferId,
    transfer: stripeTransferId
      ? { amount: asCents(amount), amountReversed: asCents(amountReversed) }
      : null,
  });

  it("counts live and partly reversed transfers but not fully reversed or missing ones", () => {
    expect(
      countReleasedPayouts([
        payout("tr_live", 5000, null),
        payout("tr_part", 5000, 1000),
        payout("tr_full", 5000, 5000),
        payout(null, 0, null),
      ]),
    ).toBe(2);
  });
});
