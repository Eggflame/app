import { describe, expect, it } from "vitest";
import { topUpAvailableBalance } from "./helpers/balance";
import { createTransferableAccount } from "./helpers/connect";
import { stripe } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import { createDraftInvoice, DEFAULT_CURRENCY } from "./helpers/invoice";
import { tryTransfer } from "./helpers/transfer";

const INVOICE_AMOUNT = 1000;

describe("voiding an open invoice after a transfer from balance", () => {
  it("lets Stripe void the invoice and leaves the transfer in place", async () => {
    const customer = await createCustomer();
    const draft = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: INVOICE_AMOUNT, description: "Contract item" }],
    });
    const open = await stripe.invoices.finalizeInvoice(draft.id, {
      auto_advance: false,
    });
    expect(open.status).toBe("open");
    console.info(`invoice ${open.id} is open and unpaid`);

    const account = await createTransferableAccount();
    await topUpAvailableBalance(INVOICE_AMOUNT * 2, DEFAULT_CURRENCY);
    const released = await tryTransfer({
      amount: INVOICE_AMOUNT,
      currency: DEFAULT_CURRENCY,
      destination: account.id,
    });
    expect(released.ok).toBe(true);
    if (!released.ok) return;

    const voided = await stripe.invoices.voidInvoice(open.id);
    console.info(`invoice ${voided.id} status after void: ${voided.status}`);
    expect(voided.status).toBe("void");

    const transfer = await stripe.transfers.retrieve(released.transfer.id);
    console.info(
      `transfer ${transfer.id} after void: reversed=${transfer.reversed} amount_reversed=${transfer.amount_reversed}`,
    );
    expect(transfer.reversed).toBe(false);
    expect(transfer.amount_reversed).toBe(0);
    expect(transfer.amount).toBe(INVOICE_AMOUNT);
  });
});
