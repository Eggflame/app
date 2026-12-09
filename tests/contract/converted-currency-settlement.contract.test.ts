import { describe, expect, it } from "vitest";
import {
  netReceivedCents,
  proportionalSplit,
} from "@/features/payouts/settlement-math";
import { asCents } from "@/lib/money";
import { contractMetadata, stripe, track } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import {
  chargeOfInvoice,
  createDraftInvoice,
  finalizeAndPay,
} from "./helpers/invoice";

const NET_AMOUNT = 10000;
const GROSS_AMOUNT = 12100;

describe("converted currency settlement split", () => {
  it("pays creators their share of the net received amount, not the VAT-inclusive one", async (context) => {
    const taxRate = await stripe.taxRates.create({
      display_name: "Contract VAT",
      percentage: 21,
      inclusive: false,
      metadata: contractMetadata,
    });
    track("tax-rate", taxRate.id, () =>
      stripe.taxRates.update(taxRate.id, { active: false }),
    );
    console.info(`tax rate ${taxRate.id}`);

    const customer = await createCustomer();
    const draft = await createDraftInvoice({
      customer: customer.id,
      currency: "gbp",
      items: [
        { amount: NET_AMOUNT, description: "Net item", taxRates: [taxRate.id] },
      ],
    });
    const paid = await finalizeAndPay(draft.id, customer.id);
    expect(paid.status).toBe("paid");
    expect(paid.total).toBe(GROSS_AMOUNT);
    expect(paid.total_excluding_tax).toBe(NET_AMOUNT);
    console.info(`invoice ${paid.id} total ${paid.total}`);

    const charge = await chargeOfInvoice(draft.id);
    const balanceTransaction = charge.balance_transaction;
    if (!balanceTransaction || typeof balanceTransaction === "string") {
      throw new Error("Charge has no expanded balance transaction.");
    }
    console.info(
      `charge ${charge.id} balance transaction ${balanceTransaction.id} ${balanceTransaction.amount} ${balanceTransaction.currency}`,
    );

    if (balanceTransaction.currency === "gbp") {
      context.skip(
        "Platform settles in GBP, so there is no conversion to observe. Use a platform account whose default currency is not GBP.",
      );
      return;
    }

    const receivedNet = netReceivedCents({
      receivedCents: asCents(balanceTransaction.amount),
      invoiceTotalCents: asCents(paid.total),
      invoiceTotalExcludingTaxCents: asCents(
        paid.total_excluding_tax ?? paid.total,
      ),
    });
    const creatorTotal = proportionalSplit({
      receivedCents: receivedNet,
      brandInvoiceTotalCents: asCents(NET_AMOUNT),
      lineItemBrandAmountCents: asCents(NET_AMOUNT),
    });

    const expectedNet = Math.floor(
      (balanceTransaction.amount * NET_AMOUNT) / GROSS_AMOUNT,
    );
    expect(creatorTotal).toBe(expectedNet);
    expect(creatorTotal).toBeLessThan(balanceTransaction.amount);
    expect(creatorTotal).not.toBe(balanceTransaction.amount);
  });
});
