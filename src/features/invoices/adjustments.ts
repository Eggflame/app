import type Stripe from "stripe";
import { emitAdminEvent } from "@/features/notifications/admin";
import { chargeOfInvoice } from "@/features/payouts/settlement";
import { getStripeInvoiceWithPayments } from "@/features/payouts/stripe";
import { formatCurrency } from "@/lib/format";
import { logger } from "@/lib/logger";
import { asCents, sumCents } from "@/lib/money";
import { stripe } from "@/lib/stripe";
import { getInvoiceByStripeId, updateInvoiceAdjustments } from "./db";

// See docs/domain/billing.md § Webhooks

/**
 * Handle Stripe `charge.refunded`. The event only names the charge, so the
 * invoice it paid is found through the charge's PaymentIntent, then the whole
 * invoice is re-read from Stripe.
 */
export async function handleChargeRefunded(charge: Stripe.Charge) {
  const paymentIntentId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id;
  if (!paymentIntentId) {
    logger.info(
      { chargeId: charge.id },
      "Received charge.refunded without a payment intent",
    );
    return;
  }

  const payments = await stripe.invoicePayments.list({
    payment: { type: "payment_intent", payment_intent: paymentIntentId },
    limit: 1,
  });
  const invoice = payments.data[0]?.invoice;
  if (!invoice) {
    logger.info(
      { chargeId: charge.id },
      "Received charge.refunded for a charge that pays no invoice",
    );
    return;
  }

  await mirrorInvoiceAdjustments(
    typeof invoice === "string" ? invoice : invoice.id,
  );
}

/** Handle Stripe `credit_note.created` and `credit_note.voided`. */
export async function handleCreditNoteChanged(creditNote: Stripe.CreditNote) {
  await mirrorInvoiceAdjustments(
    typeof creditNote.invoice === "string"
      ? creditNote.invoice
      : creditNote.invoice.id,
  );
}

/**
 * Stripe keeps a refunded or credited invoice "paid", so the amounts are
 * mirrored beside the status. Both are re-read from Stripe and written as
 * absolute values, which makes redelivery and out-of-order delivery converge.
 * Admins are told only when a stored amount changes to a non-zero value.
 */
async function mirrorInvoiceAdjustments(stripeInvoiceId: string) {
  const invoice = await getInvoiceByStripeId(stripeInvoiceId);
  if (!invoice) {
    logger.info(
      { stripeInvoiceId },
      "Received refund or credit note event for unknown invoice",
    );
    return;
  }

  const fresh = await readStripeAdjustments(stripeInvoiceId);
  if (
    invoice.amountRefunded === fresh.amountRefunded &&
    invoice.amountCredited === fresh.amountCredited
  ) {
    return;
  }

  await updateInvoiceAdjustments(invoice.id, fresh);

  const label = invoice.stripeInvoiceNumber ?? invoice.stripeInvoiceId;
  const campaignName = invoice.campaign.name;
  const notices = [
    {
      verb: "refunded",
      previous: asCents(invoice.amountRefunded) ?? sumCents(),
      current: fresh.amountRefunded,
    },
    {
      verb: "credited",
      previous: asCents(invoice.amountCredited) ?? sumCents(),
      current: fresh.amountCredited,
    },
  ];
  for (const { verb, previous, current } of notices) {
    if (current === previous || current <= 0) continue;
    await emitAdminEvent({
      type: "generic",
      title: `Brand invoice ${verb} for ${campaignName}`,
      body: `${formatCurrency(current, invoice.currency)} ${verb} in total on invoice ${label}. Unreleased payouts on this campaign are blocked until you review it.`,
      entity: "campaign",
      entityId: invoice.campaign.id,
    });
  }

  logger.info(
    {
      invoiceId: invoice.id,
      campaignId: invoice.campaignId,
      ...fresh,
    },
    "Mirrored invoice refunds and credit notes",
  );
}

async function readStripeAdjustments(stripeInvoiceId: string) {
  const invoice = await getStripeInvoiceWithPayments(stripeInvoiceId);
  const charge = await chargeOfInvoice(invoice);
  return {
    amountRefunded: asCents(charge?.amount_refunded ?? null) ?? sumCents(),
    amountCredited: sumCents(
      asCents(invoice.post_payment_credit_notes_amount),
      asCents(invoice.pre_payment_credit_notes_amount),
    ),
  };
}
