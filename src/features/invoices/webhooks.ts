import type Stripe from "stripe";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import {
  getPendingPayoutsByCampaignId,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import { createStripeTransfer } from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { getInvoiceByStripeId } from "./db";

export async function handleInvoicePaid(stripeInvoice: Stripe.Invoice) {
  const invoice = await getInvoiceByStripeId(stripeInvoice.id);
  if (!invoice) {
    logger.warn(
      { stripeInvoiceId: stripeInvoice.id },
      "Received invoice.paid for unknown invoice",
    );
    return;
  }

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

    const transfer = await createStripeTransfer({
      amountCents: creatorAmountCents,
      stripeAccountId: creator.stripeAccountId,
      campaignId: invoice.campaignId,
    });

    await updatePayoutTransfer(payout.id, transfer.id);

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
