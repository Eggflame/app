"use server";

import { getStripeAccountStatus } from "@/features/creators/stripe";
import { updatePayoutTransfer } from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import { releaseSinglePayoutSchema } from "@/features/payouts/schemas";
import {
  createStripeTransfer,
  extractStripeTransferFields,
} from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminReleaseSinglePayoutAction = adminActionClient
  .inputSchema(releaseSinglePayoutSchema)
  .action(async ({ parsedInput }) => {
    const { payoutId } = parsedInput;

    const payout = await db.payout.findUnique({
      where: { id: payoutId },
      include: {
        lineItem: {
          include: { creator: { include: { organization: true } } },
        },
        campaign: true,
      },
    });

    if (!payout) {
      throw new ActionError("Payout not found");
    }

    if (payout.stripeTransferId) {
      throw new ActionError("Payout has already been released");
    }

    const creator = payout.lineItem?.creator;
    if (!creator?.stripeAccountId) {
      throw new ActionError("Creator does not have a Stripe account connected");
    }

    // Verify creator's Stripe account is still verified
    const stripeStatus = await getStripeAccountStatus(creator.stripeAccountId);
    if (!stripeStatus.isDetailsSubmitted || !stripeStatus.canReceivePayouts) {
      throw new ActionError(
        `Creator "${creator.organization.name}" is not verified on Stripe. Outstanding requirements: ${stripeStatus.currentlyDue.join(", ") || "account not fully configured"}`,
      );
    }

    const amountCents = payout.lineItem?.amount ?? 0;
    if (amountCents <= 0) {
      throw new ActionError("Payout amount must be greater than zero");
    }

    const transfer = await createStripeTransfer({
      amountCents,
      stripeAccountId: creator.stripeAccountId,
      campaignId: payout.campaignId,
      idempotencyKey: `payout-${payout.id}`,
    });

    await updatePayoutTransfer(
      payout.id,
      transfer.id,
      extractStripeTransferFields(transfer),
    );

    logger.info(
      {
        payoutId: payout.id,
        transferId: transfer.id,
        campaignId: payout.campaignId,
        creatorId: creator.id,
        amountCents,
      },
      "Single payout released to creator",
    );

    await sendPayoutReleasedEmail({
      creatorId: creator.id,
      campaignName: payout.campaign.name,
      amountCents,
    });

    return {
      payoutId: payout.id,
      transferId: transfer.id,
      amount: amountCents,
    };
  });
