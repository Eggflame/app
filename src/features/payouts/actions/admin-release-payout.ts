"use server";

import { getStripeAccountStatus } from "@/features/creators/stripe";
import { getInvoiceById } from "@/features/invoices/db";
import { getStripeInvoice } from "@/features/invoices/stripe";
import { updatePayoutTransfer } from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import { releasePayoutSchema } from "@/features/payouts/schemas";
import {
  createStripeTransfer,
  extractStripeTransferFields,
} from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminReleasePayoutAction = adminActionClient
  .inputSchema(releasePayoutSchema)
  .action(async ({ parsedInput }) => {
    const { invoiceId } = parsedInput;

    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) {
      throw new ActionError("Invoice not found");
    }

    // Get payouts for this campaign that haven't been released
    const payouts = await db.payout.findMany({
      where: {
        campaignId: invoice.campaignId,
        stripeTransferId: null,
      },
      include: {
        campaign: { select: { name: true } },
        lineItem: {
          include: {
            creator: { include: { organization: true } },
          },
        },
      },
    });

    if (payouts.length === 0) {
      throw new ActionError("No pending payouts found for this campaign");
    }

    // Verify invoice is paid on Stripe
    const stripeInvoice = await getStripeInvoice(invoice.stripeInvoiceId);
    if (stripeInvoice.status !== "paid") {
      throw new ActionError(
        `Invoice is not paid yet (status: ${stripeInvoice.status})`,
      );
    }

    const released = [];
    const failed: { creatorName: string; reason: string }[] = [];

    for (const payout of payouts) {
      const creator = payout.lineItem?.creator;
      if (!creator?.stripeAccountId) {
        failed.push({
          creatorName: creator?.organization.name ?? "Unknown",
          reason: "No Stripe account connected",
        });
        continue;
      }

      const creatorAmountCents = payout.lineItem?.amount ?? 0;
      if (creatorAmountCents <= 0) continue;

      // Verify creator's Stripe account before transferring
      try {
        const stripeStatus = await getStripeAccountStatus(
          creator.stripeAccountId,
        );
        if (
          !stripeStatus.isDetailsSubmitted ||
          !stripeStatus.canReceivePayouts
        ) {
          failed.push({
            creatorName: creator.organization.name,
            reason: "Stripe account not verified",
          });
          logger.warn(
            { payoutId: payout.id, creatorId: creator.id },
            "Skipping payout release: creator Stripe account not verified",
          );
          continue;
        }
      } catch {
        failed.push({
          creatorName: creator.organization.name,
          reason: "Failed to verify Stripe account",
        });
        continue;
      }

      const transfer = await createStripeTransfer({
        amountCents: creatorAmountCents,
        stripeAccountId: creator.stripeAccountId,
        campaignId: invoice.campaignId,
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
          campaignId: invoice.campaignId,
          creatorAmountCents,
        },
        "Payout released to creator",
      );

      await sendPayoutReleasedEmail({
        creatorId: creator.id,
        campaignName: payout.campaign.name,
        amountCents: creatorAmountCents,
      });

      released.push({
        payoutId: payout.id,
        transferId: transfer.id,
        creatorAmount: creatorAmountCents,
      });
    }

    if (released.length === 0 && failed.length > 0) {
      throw new ActionError(
        `All payouts failed: ${failed.map((f) => `${f.creatorName} (${f.reason})`).join(", ")}`,
      );
    }

    return { released, failed };
  });
