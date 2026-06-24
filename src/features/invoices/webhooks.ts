import type Stripe from "stripe";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { logger } from "@/lib/logger";
import { getInvoiceByStripeId, updateInvoiceStripeFields } from "./db";
import { extractStripeInvoiceFields } from "./stripe";

/**
 * Handle Stripe `invoice.paid` — the payment half of the split gate. Reconcile
 * auto-releases any auto-mode payout whose deliverable is already approved and
 * auto-completes the campaign if every deliverable is approved. Idempotent, so
 * Stripe redelivery of the event never double-pays.
 */
export async function handleInvoicePaid(stripeInvoice: Stripe.Invoice) {
  const invoice = await getInvoiceByStripeId(stripeInvoice.id);
  if (!invoice) {
    logger.warn(
      { stripeInvoiceId: stripeInvoice.id },
      "Received invoice.paid for unknown invoice",
    );
    return;
  }

  await updateInvoiceStripeFields(
    invoice.id,
    extractStripeInvoiceFields(stripeInvoice),
  );

  logger.info(
    { invoiceId: invoice.id, campaignId: invoice.campaignId },
    "Invoice paid, reconciling campaign",
  );

  await reconcileCampaign(invoice.campaignId);
}
