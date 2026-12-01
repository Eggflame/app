import { describe, expect, it } from "vitest";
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
        }),
      ).toBe(expected);
    },
  );

  it("never calls a payout ready while its deliverable is unapproved", () => {
    expect(
      payoutDisplayStatus({
        stripeTransferId: null,
        invoiceStatus: "paid",
        deliverableStatus: "pending",
      }),
    ).not.toBe("pending");
  });
});
