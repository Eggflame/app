"use server";

import { getInvoiceById } from "@/features/invoices/db";
import { getStripeInvoice } from "@/features/invoices/stripe";
import {
  getPayoutByCampaignId,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { releasePayoutSchema } from "@/features/payouts/schemas";
import { createStripeTransfer } from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminReleasePayoutAction = adminActionClient
  .inputSchema(releasePayoutSchema)
  .action(async ({ parsedInput }) => {
    const { invoiceId } = parsedInput;

    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) {
      throw new ActionError("Invoice not found");
    }

    // Get the payout for this campaign
    const payout = await getPayoutByCampaignId(invoice.campaignId);
    if (!payout) {
      throw new ActionError("No payout found for this campaign");
    }

    if (payout.stripeTransferId) {
      throw new ActionError(
        "Payout has already been released for this campaign",
      );
    }

    // Verify invoice is paid on Stripe
    const stripeInvoice = await getStripeInvoice(invoice.stripeInvoiceId);
    if (stripeInvoice.status !== "paid") {
      throw new ActionError(
        `Invoice is not paid yet (status: ${stripeInvoice.status})`,
      );
    }

    // Calculate creator amount using payout's fee rate
    const totalAmountCents = stripeInvoice.amount_paid;
    const platformFeeCents = Math.round(
      totalAmountCents * (payout.platformFeeRate / 100),
    );
    const creatorAmountCents = totalAmountCents - platformFeeCents;

    const creator = payout.campaign.creator;
    if (!creator?.stripeAccountId) {
      throw new ActionError("Creator does not have a Stripe account");
    }

    // Create the transfer
    const transfer = await createStripeTransfer({
      amountCents: creatorAmountCents,
      stripeAccountId: creator.stripeAccountId,
      campaignId: invoice.campaignId,
    });

    // Update payout with transfer ID
    await updatePayoutTransfer(payout.id, transfer.id);

    logger.info(
      {
        payoutId: payout.id,
        transferId: transfer.id,
        campaignId: invoice.campaignId,
        totalAmountCents,
        platformFeeCents,
        creatorAmountCents,
      },
      "Payout released to creator",
    );

    return {
      transferId: transfer.id,
      creatorAmount: creatorAmountCents,
      platformFee: platformFeeCents,
    };
  });
