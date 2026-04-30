import type Stripe from "stripe";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import {
  getPendingPayoutsByCampaignId,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import {
  createStripeTransfer,
  extractStripeTransferFields,
} from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { getInvoiceByStripeId, updateInvoiceStripeFields } from "./db";
import { extractStripeInvoiceFields } from "./stripe";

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

  const payouts = await getPendingPayoutsByCampaignId(invoice.campaignId);

  if (payouts.length === 0) {
    logger.info(
      { campaignId: invoice.campaignId },
      "No pending payouts for this campaign",
    );
    return;
  }

  const campaign = await db.campaign.findUnique({
    where: { id: invoice.campaignId },
    select: { name: true },
  });

  for (const payout of payouts) {
    const creator = payout.lineItem?.creator;
    if (!creator?.stripeAccountId) {
      logger.warn(
        { payoutId: payout.id },
        "Skipping payout: creator has no Stripe account",
      );
      continue;
    }

    if (creator.payoutMode !== "auto") {
      logger.info(
        { payoutId: payout.id, creatorId: creator.id },
        "Skipping payout: creator payoutMode is manual",
      );
      continue;
    }

    // Re-check that this payout hasn't been released by a concurrent webhook
    const freshPayout = await db.payout.findUnique({
      where: { id: payout.id },
      select: { stripeTransferId: true },
    });
    if (freshPayout?.stripeTransferId) {
      logger.info(
        { payoutId: payout.id },
        "Skipping payout: already released by concurrent webhook",
      );
      continue;
    }

    const creatorAmountCents = payout.lineItem?.amount ?? 0;
    if (creatorAmountCents <= 0) continue;

    try {
      const stripeStatus = await getStripeAccountStatus(
        creator.stripeAccountId,
      );
      if (!stripeStatus.isDetailsSubmitted || !stripeStatus.canReceivePayouts) {
        logger.warn(
          { payoutId: payout.id, creatorId: creator.id },
          "Skipping automatic payout: creator Stripe account not verified, flagging for admin review",
        );
        continue;
      }
    } catch {
      logger.error(
        { payoutId: payout.id, creatorId: creator.id },
        "Failed to verify creator Stripe account, skipping automatic payout",
      );
      continue;
    }

    // Auto-mode multi-currency wiring lives in #100. For now this webhook
    // path only handles the legacy EUR case: we pass the line-item cents
    // through as EUR so behaviour is unchanged for EUR campaigns.
    const transfer = await createStripeTransfer({
      eurAmountCents: creatorAmountCents,
      stripeAccountId: creator.stripeAccountId,
      campaignId: invoice.campaignId,
      payoutId: payout.id,
      idempotencyKey: `payout-${payout.id}`,
    });

    await updatePayoutTransfer(
      payout.id,
      transfer.id,
      extractStripeTransferFields(transfer),
    );

    await sendPayoutReleasedEmail({
      creatorId: creator.id,
      campaignName: campaign?.name ?? "Unknown campaign",
      amountCents: creatorAmountCents,
    });

    logger.info(
      {
        payoutId: payout.id,
        transferId: transfer.id,
        campaignId: invoice.campaignId,
        creatorAmountCents,
      },
      "Automatic payout released to creator",
    );
  }
}
