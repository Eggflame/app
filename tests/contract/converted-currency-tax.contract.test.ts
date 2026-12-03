import { describe, expect, it } from "vitest";
import { contractMetadata, stripe, track } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import {
  chargeOfInvoice,
  createDraftInvoice,
  finalizeAndPay,
} from "./helpers/invoice";

const NET_AMOUNT = 10000;
const GROSS_AMOUNT = 12100;

describe("converted currency invoice with exclusive tax", () => {
  it("settles the tax-inclusive total in the platform currency", async (context) => {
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
    expect(draft.total_excluding_tax).toBe(NET_AMOUNT);
    expect(draft.total).toBe(GROSS_AMOUNT);

    const paid = await finalizeAndPay(draft.id, customer.id);
    expect(paid.status).toBe("paid");
    expect(paid.amount_paid).toBe(GROSS_AMOUNT);

    const charge = await chargeOfInvoice(draft.id);
    expect(charge.currency).toBe("gbp");
    expect(charge.amount).toBe(GROSS_AMOUNT);

    const balanceTransaction = charge.balance_transaction;
    if (!balanceTransaction || typeof balanceTransaction === "string") {
      throw new Error("Charge has no expanded balance transaction.");
    }
    console.info(
      `balance transaction ${balanceTransaction.id} ${balanceTransaction.amount} ${balanceTransaction.currency} rate ${balanceTransaction.exchange_rate}`,
    );

    if (balanceTransaction.currency === "gbp") {
      context.skip(
        "Platform settles in GBP, so there is no conversion to observe. Use a platform account whose default currency is not GBP.",
      );
      return;
    }

    const rate = balanceTransaction.exchange_rate;
    expect(rate).toEqual(expect.any(Number));
    if (rate === null) return;
    expect(
      Math.abs(balanceTransaction.amount - GROSS_AMOUNT * rate),
    ).toBeLessThanOrEqual(1);
    expect(balanceTransaction.amount).toBeGreaterThan(
      Math.round(NET_AMOUNT * rate),
    );
  });
});
