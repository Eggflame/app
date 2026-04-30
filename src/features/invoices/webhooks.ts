import type Stripe from "stripe";
import { releaseAutoPayoutsForCampaign } from "@/features/payouts/release-payout";
import { logger } from "@/lib/logger";
import { getInvoiceByStripeId, updateInvoiceStripeFields } from "./db";
import { extractStripeInvoiceFields } from "./stripe";

/**
 * Handle Stripe `invoice.paid` for the brand-side invoice.
 *
 * Auto-mode payouts go through the SAME shared release core as manual mode
 * (`releasePayoutCore` in `features/payouts/release-payout.ts`). When the
 * campaign is not yet `completed`, individual payouts return
 * `kind: "deferred"` from the core and are logged here as a deferral, not
 * an error — the campaign-completed sweep
 * (`releaseAutoPayoutsForCampaign`, fired from
 * `adminTransitionCampaignStatusAction`) will retry them once the admin
 * marks the campaign completed.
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

  // Update denormalized Stripe fields
  await updateInvoiceStripeFields(
    invoice.id,
    extractStripeInvoiceFields(stripeInvoice),
  );

  logger.info(
    { invoiceId: invoice.id, campaignId: invoice.campaignId },
    "Invoice paid, checking for automatic payouts",
  );

  await releaseAutoPayoutsForCampaign(invoice.campaignId);
}
