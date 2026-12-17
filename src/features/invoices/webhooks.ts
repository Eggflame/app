import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { voidRevertCampaign } from "@/features/campaigns/void-revert";
import { readInvoiceFundsAvailableAt } from "@/features/payouts/settlement";
import { afterReply } from "@/lib/after-reply";
import { logger } from "@/lib/logger";
import {
  deleteInvoiceById,
  getInvoiceByStripeId,
  setInvoiceFundsAvailableAt,
} from "./db";
import { sendInvoiceToExtraRecipients } from "./recipient-emails";
import { syncInvoiceFromStripe } from "./sync";

/**
 * Handle Stripe `invoice.sent`. Stripe has emailed the billing email; after
 * the mirror is synced, Eggflame emails the brand's extra recipients itself.
 * A sync failure still throws so Stripe retries. The send never throws, and
 * its per-address claims make a redelivery send nothing twice.
 */
export async function handleInvoiceSent(stripeInvoiceId: string) {
  const invoice = await syncInvoiceFromStripe(stripeInvoiceId);
  if (!invoice) return;
  await sendInvoiceToExtraRecipients(invoice.id);
}

/**
 * Handle Stripe `invoice.paid`, the payment half of the split gate. The paid
 * invoice and its funds date are stored before the reply, so a failure there
 * makes Stripe retry. Reconcile runs after the reply: it auto-releases any
 * auto-mode payout whose deliverable is already approved and auto-completes
 * the campaign. Idempotent, so Stripe redelivery of the event never
 * double-pays.
 */
export async function handleInvoicePaid(stripeInvoiceId: string) {
  const invoice = await syncInvoiceFromStripe(stripeInvoiceId);
  if (!invoice) return;

  await captureFundsAvailability(invoice.id, stripeInvoiceId);

  logger.info(
    { invoiceId: invoice.id, campaignId: invoice.campaignId },
    "Invoice paid, reconciling campaign",
  );

  const { campaignId } = invoice;
  afterReply("invoice.paid reconcile", () => reconcileCampaign(campaignId));
}

/**
 * Stores when the payment lands on the platform balance so the release gate can
 * wait for it. A read failure leaves the field null, which keeps the previous
 * behaviour of releasing as soon as the invoice is paid.
 */
async function captureFundsAvailability(
  invoiceId: string,
  stripeInvoiceId: string,
) {
  try {
    const fundsAvailableAt = await readInvoiceFundsAvailableAt(stripeInvoiceId);
    if (!fundsAvailableAt) return;
    await setInvoiceFundsAvailableAt(invoiceId, fundsAvailableAt);
  } catch (error) {
    logger.warn(
      { error, invoiceId, stripeInvoiceId },
      "Could not read funds availability for paid invoice",
    );
  }
}

/**
 * Handle Stripe `invoice.voided`, from either Stripe itself or our own void
 * action. The mirror is synced first so the campaign is judged on what Stripe
 * currently says, then the campaign is returned to draft so its line items,
 * fees and reference ID become editable again. Both steps are idempotent, so a
 * redelivery after the campaign was re-activated changes nothing.
 */
export async function handleInvoiceVoided(stripeInvoiceId: string) {
  const invoice = await syncInvoiceFromStripe(stripeInvoiceId);
  if (!invoice) return;

  const result = await voidRevertCampaign(invoice.campaignId);

  if (result.kind === "failed") {
    logger.error(
      {
        invoiceId: invoice.id,
        campaignId: invoice.campaignId,
        reason: result.reason,
      },
      "Invoice voided but campaign could not return to draft",
    );
    return;
  }

  logger.info(
    { invoiceId: invoice.id, campaignId: invoice.campaignId, ...result },
    "Processed invoice.voided",
  );
}

/**
 * Handle Stripe `invoice.deleted`. A draft deleted in Stripe can't be
 * re-fetched, so the app row is removed outright rather than synced. The
 * campaign falls back to the "retry campaign invoice" state, which already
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
