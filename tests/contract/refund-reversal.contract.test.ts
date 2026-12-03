import { describe, expect, it } from "vitest";
import { createTransferableAccount } from "./helpers/connect";
import { contractMetadata, stripe } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import {
  chargeOfInvoice,
  createDraftInvoice,
  DEFAULT_CURRENCY,
  finalizeAndPay,
} from "./helpers/invoice";

const INVOICE_AMOUNT = 1000;
const REFUND_AMOUNT = 300;
const CREDIT_AMOUNT = 200;
const TRANSFER_AMOUNT = 400;

async function payInvoice() {
  const customer = await createCustomer();
  const draft = await createDraftInvoice({
    customer: customer.id,
    items: [{ amount: INVOICE_AMOUNT, description: "Contract item" }],
  });
  const paid = await finalizeAndPay(draft.id, customer.id);
  expect(paid.status).toBe("paid");
  return paid;
}

describe("refunds, credit notes and transfer reversals", () => {
  it("reports a partial refund through charge.amount_refunded", async () => {
    const paid = await payInvoice();
    const charge = await chargeOfInvoice(paid.id);
    expect(charge.amount_refunded).toBe(0);

    const refund = await stripe.refunds.create({
      charge: charge.id,
      amount: REFUND_AMOUNT,
      metadata: contractMetadata,
    });
    console.info(`refund ${refund.id} ${REFUND_AMOUNT}`);

    const refunded = await stripe.charges.retrieve(charge.id);
    console.info(
      `charge ${refunded.id} amount_refunded ${refunded.amount_refunded}`,
    );
    expect(refunded.amount_refunded).toBe(REFUND_AMOUNT);
    expect((await stripe.invoices.retrieve(paid.id)).status).toBe("paid");
  });

  it("finds the invoice of a charge through its payment intent", async () => {
    const paid = await payInvoice();
    const charge = await chargeOfInvoice(paid.id);
    const paymentIntentId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id;
    expect(paymentIntentId).toBeDefined();

    const payments = await stripe.invoicePayments.list({
      payment: { type: "payment_intent", payment_intent: paymentIntentId },
      limit: 1,
    });
    const invoice = payments.data[0]?.invoice;
    console.info(`payment intent ${paymentIntentId} pays invoice ${invoice}`);
    expect(typeof invoice === "string" ? invoice : invoice?.id).toBe(paid.id);
  });

  it("reports a credit note on a paid invoice through post_payment_credit_notes_amount", async () => {
    const paid = await payInvoice();
    const lineId = paid.lines.data[0]?.id;
    expect(lineId).toBeDefined();

    const creditNote = await stripe.creditNotes.create({
      invoice: paid.id,
      lines: [
        {
          type: "invoice_line_item",
          invoice_line_item: lineId,
          amount: CREDIT_AMOUNT,
        },
      ],
      out_of_band_amount: CREDIT_AMOUNT,
      metadata: contractMetadata,
    });
    console.info(`credit note ${creditNote.id} ${CREDIT_AMOUNT}`);

    const credited = await stripe.invoices.retrieve(paid.id);
    console.info(
      `invoice ${credited.id} post_payment_credit_notes_amount ${credited.post_payment_credit_notes_amount} pre_payment_credit_notes_amount ${credited.pre_payment_credit_notes_amount}`,
    );
    expect(credited.post_payment_credit_notes_amount).toBe(CREDIT_AMOUNT);
    expect(credited.status).toBe("paid");
  });

  it("reports a fully reversed transfer through amount_reversed and reversed", async () => {
    const paid = await payInvoice();
    const charge = await chargeOfInvoice(paid.id);
    const account = await createTransferableAccount();
    const transfer = await stripe.transfers.create({
      amount: TRANSFER_AMOUNT,
      currency: DEFAULT_CURRENCY,
      destination: account.id,
      source_transaction: charge.id,
      metadata: contractMetadata,
    });
    console.info(`transfer ${transfer.id} ${TRANSFER_AMOUNT}`);
    expect(transfer.amount_reversed).toBe(0);
    expect(transfer.reversed).toBe(false);

    const reversal = await stripe.transfers.createReversal(transfer.id, {
      amount: TRANSFER_AMOUNT,
    });
    console.info(`reversal ${reversal.id} ${TRANSFER_AMOUNT}`);

    const reversed = await stripe.transfers.retrieve(transfer.id);
    console.info(
      `transfer ${reversed.id} amount_reversed ${reversed.amount_reversed} reversed ${reversed.reversed}`,
    );
    expect(reversed.amount_reversed).toBe(reversed.amount);
    expect(reversed.reversed).toBe(true);
  });
});
