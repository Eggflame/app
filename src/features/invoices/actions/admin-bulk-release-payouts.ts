"use server";

import {
  enrichInvoice,
  getInvoiceById,
  updateInvoiceTransfer,
} from "@/features/invoices/db";
import { bulkReleasePayoutsSchema } from "@/features/invoices/schemas";
import { createStripeTransfer } from "@/features/invoices/stripe";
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

        if (invoice.stripeTransferId) {
          throw new Error("Payout already released");
        }

        const creator = invoice.campaign.creator;
        if (!creator?.stripeAccountId) {
          throw new Error("Creator does not have a Stripe account");
        }

        const platformFeeCents = Math.round(
          enriched.amountPaid * (invoice.platformFeeRate / 100),
        );
        const creatorAmountCents = enriched.amountPaid - platformFeeCents;

        const transfer = await createStripeTransfer({
          amountCents: creatorAmountCents,
          stripeAccountId: creator.stripeAccountId,
          invoiceId: invoice.id,
        });

        await updateInvoiceTransfer(invoice.id, transfer.id);

        logger.info(
          {
            invoiceId: invoice.id,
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
