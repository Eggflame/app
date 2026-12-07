import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { deriveWaitingOn } from "@/features/campaigns/waiting-on";
import { WaitingOnCell } from "./waiting-on-cell";

describe("WaitingOnCell", () => {
  it('the campaigns table "Waiting on" column shows the blocked state for a payouts-blocked campaign', () => {
    const value = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: 1_000,
      },
      lineItems: [
        {
          amount: 10_000,
          deliverable: { status: "approved" },
          payout: { stripeTransferId: null, selfBillingStatus: "pending" },
        },
      ],
    });
    expect(renderToString(<WaitingOnCell value={value} />)).toContain(
      "Payout blocked",
    );
  });
});
