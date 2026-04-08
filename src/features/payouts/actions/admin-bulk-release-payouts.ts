"use server";

import { enrichInvoice, getInvoiceById } from "@/features/invoices/db";
import {
  getPayoutByCampaignId,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { bulkReleasePayoutsSchema } from "@/features/payouts/schemas";
import { createStripeTransfer } from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { adminActionClient } from "@/lib/safe-action";

export const adminBulkReleasePayoutsAction = adminActionClient
  .inputSchema(bulkReleasePayoutsSchema)
  .action(async ({ parsedInput }) => {
    const { invoiceIds } = parsedInput;

    const results = await Promise.allSettled(
      invoiceIds.map(async (invoiceId) => {
        const invoice = await getInvoiceById(invoiceId);
        if (!invoice) {
          throw new Error("Invoice not found");
        }

        const enriched = await enrichInvoice(invoice);

        if (enriched.status !== "paid") {
          throw new Error(`Invoice is not paid (status: ${enriched.status})`);
        }

        const payout = await getPayoutByCampaignId(invoice.campaignId);
        if (!payout) {
          throw new Error("No payout found for this campaign");
        }

        if (payout.stripeTransferId) {
          throw new Error("Payout already released");
        }

        const creator = payout.campaign.creator;
        if (!creator?.stripeAccountId) {
          throw new Error("Creator does not have a Stripe account");
        }

        const platformFeeCents = Math.round(
          enriched.amountPaid * (payout.platformFeeRate / 100),
        );
        const creatorAmountCents = enriched.amountPaid - platformFeeCents;

        const transfer = await createStripeTransfer({
          amountCents: creatorAmountCents,
          stripeAccountId: creator.stripeAccountId,
          campaignId: invoice.campaignId,
        });

        await updatePayoutTransfer(payout.id, transfer.id);

        logger.info(
          {
            payoutId: payout.id,
            transferId: transfer.id,
            creatorAmountCents,
            platformFeeCents,
          },
          "Bulk payout released to creator",
        );

        return invoice.id;
      }),
    );

    const succeeded: string[] = [];
    const failed: { id: string; reason: string }[] = [];

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result && result.status === "fulfilled") {
        succeeded.push(result.value);
      } else if (result && result.status === "rejected") {
        failed.push({
          id: invoiceIds[i] ?? "unknown",
          reason:
            result.reason instanceof Error
              ? result.reason.message
              : "Unknown error",
        });
      }
    }

    return { succeeded, failed };
  });
