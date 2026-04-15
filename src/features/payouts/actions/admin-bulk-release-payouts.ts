"use server";

import { getStripeAccountStatus } from "@/features/creators/stripe";
import { getInvoiceById, toEnrichedInvoice } from "@/features/invoices/db";
import { updatePayoutTransfer } from "@/features/payouts/db";
import { sendPayoutReleasedEmail } from "@/features/payouts/email";
import { bulkReleasePayoutsSchema } from "@/features/payouts/schemas";
import { createStripeTransfer } from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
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

        const enriched = toEnrichedInvoice(invoice);

        if (enriched.status !== "paid") {
          throw new Error(`Invoice is not paid (status: ${enriched.status})`);
        }

        // Get unreleased payouts for this campaign
        const payouts = await db.payout.findMany({
          where: {
            campaignId: invoice.campaignId,
            stripeTransferId: null,
          },
          include: {
            campaign: { select: { name: true } },
            lineItem: {
              include: { creator: true },
            },
          },
        });

        if (payouts.length === 0) {
          throw new Error("No pending payouts for this campaign");
        }

        for (const payout of payouts) {
          const creator = payout.lineItem?.creator;
          if (!creator?.stripeAccountId) continue;

          const creatorAmountCents = payout.lineItem?.amount ?? 0;
          if (creatorAmountCents <= 0) continue;

          // Verify creator's Stripe account before transferring
          const stripeStatus = await getStripeAccountStatus(
            creator.stripeAccountId,
          );
          if (
            !stripeStatus.isDetailsSubmitted ||
            !stripeStatus.canReceivePayouts
          ) {
            logger.warn(
              { payoutId: payout.id, creatorId: creator.id },
              "Skipping bulk payout release: creator Stripe account not verified",
            );
            continue;
          }

          const transfer = await createStripeTransfer({
            amountCents: creatorAmountCents,
            stripeAccountId: creator.stripeAccountId,
            campaignId: invoice.campaignId,
            idempotencyKey: `payout-${payout.id}`,
          });

          await updatePayoutTransfer(payout.id, transfer.id);

          await sendPayoutReleasedEmail({
            creatorId: creator.id,
            campaignName: payout.campaign.name,
            amountCents: creatorAmountCents,
          });

          logger.info(
            {
              payoutId: payout.id,
              transferId: transfer.id,
              creatorAmountCents,
            },
            "Bulk payout released to creator",
          );
        }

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
