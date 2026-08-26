import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { logger } from "@/lib/logger";
import {
  deleteInvoiceById,
  getInvoiceByStripeId,
  updateInvoiceStripeFields,
} from "./db";
import { extractStripeInvoiceFields, getStripeInvoice } from "./stripe";

/**
 * Stripe is the source of truth for a brand invoice: this re-fetches the
 * current object (never trusts the event payload, which is a snapshot at
 * emit time) and writes it onto the matching row. Safe under out-of-order or
 * replayed delivery, since every call converges on whatever Stripe currently
 * says regardless of which event triggered it.
 */
export async function syncInvoiceFromStripe(stripeInvoiceId: string) {
  const invoice = await getInvoiceByStripeId(stripeInvoiceId);
  if (!invoice) {
    logger.warn(
      { stripeInvoiceId },
      "Received Stripe invoice webhook for unknown invoice",
    );
    return null;
  }

  const fresh = await getStripeInvoice(stripeInvoiceId);
  return await updateInvoiceStripeFields(
    invoice.id,
    extractStripeInvoiceFields(fresh),
  );
}

/**
 * Handle Stripe `invoice.paid` — the payment half of the split gate. Reconcile
 * auto-releases any auto-mode payout whose deliverable is already approved and
 * auto-completes the campaign if every deliverable is approved. Idempotent, so
 * Stripe redelivery of the event never double-pays.
 */
export async function handleInvoicePaid(stripeInvoiceId: string) {
  const invoice = await syncInvoiceFromStripe(stripeInvoiceId);
  if (!invoice) return;

  logger.info(
    { invoiceId: invoice.id, campaignId: invoice.campaignId },
    "Invoice paid, reconciling campaign",
  );

  await reconcileCampaign(invoice.campaignId);
}

/**
 * Handle Stripe `invoice.deleted`. A draft deleted in Stripe can't be
 * re-fetched, so the app row is removed outright rather than synced, matching
 * what `adminDeleteInvoiceAction` does when the delete originates in the app.
 * The campaign falls back to the "retry campaign invoice" state, which already
 * recovers from an activated campaign with no persisted invoice.
 */
export async function handleInvoiceDeleted(stripeInvoiceId: string) {
  const invoice = await getInvoiceByStripeId(stripeInvoiceId);
  if (!invoice) {
    logger.warn(
      { stripeInvoiceId },
      "Received invoice.deleted for unknown invoice",
    );
    return;
  }

  await deleteInvoiceById(invoice.id);

  logger.warn(
    {
      invoiceId: invoice.id,
      campaignId: invoice.campaignId,
      brandId: invoice.brandId,
    },
    "Draft invoice deleted in Stripe; removed app row",
  );
}
