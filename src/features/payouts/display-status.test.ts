import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { payoutDisplayStatus } from "./display-status";

describe("payoutDisplayStatus", () => {
  it.each([
    ["tr_1", "paid", "approved", "released"],
    [null, "open", "approved", "awaiting_payment"],
    [null, null, "pending", "awaiting_payment"],
    [null, "paid", "pending", "awaiting_sign_off"],
    [null, "paid", null, "awaiting_sign_off"],
    [null, "paid", "approved", "pending"],
  ] as const)(
    "transfer %s, invoice %s, deliverable %s is %s",
    (stripeTransferId, invoiceStatus, deliverableStatus, expected) => {
      expect(
        payoutDisplayStatus({
          stripeTransferId,
          invoiceStatus,
          deliverableStatus,
          invoiceAdjusted: false,
          transferAmount: null,
          transferAmountReversed: null,
        }),
      ).toBe(expected);
    },
  );

  describe("reversed transfers", () => {
    const released = {
      stripeTransferId: "tr_1",
      invoiceStatus: "paid",
      deliverableStatus: "approved",
    };

    it.each([
      [50_000, 50_000, "reversed"],
      [50_000, 60_000, "reversed"],
      [50_000, 20_000, "partly_reversed"],
      [50_000, 0, "released"],
      [50_000, null, "released"],
      [null, 50_000, "partly_reversed"],
    ] as const)(
      "transfer of %s with %s reversed is %s",
      (transferAmount, transferAmountReversed, expected) => {
        expect(
          payoutDisplayStatus({
            ...released,
            invoiceAdjusted: false,
            transferAmount: asCents(transferAmount),
            transferAmountReversed: asCents(transferAmountReversed),
          }),
        ).toBe(expected);
      },
    );
  });
});
