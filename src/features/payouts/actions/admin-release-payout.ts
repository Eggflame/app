"use server";

import { getInvoiceById } from "@/features/invoices/db";
import { getStripeInvoice } from "@/features/invoices/stripe";
import { updatePayoutTransfer } from "@/features/payouts/db";
import { releasePayoutSchema } from "@/features/payouts/schemas";
import { createStripeTransfer } from "@/features/payouts/stripe";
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
        lineItem: {
          include: {
            creator: true,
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

    const results = [];

    for (const payout of payouts) {
      const creator = payout.lineItem?.creator;
      if (!creator?.stripeAccountId) {
        continue;
      }

      const creatorAmountCents = payout.lineItem?.amount ?? 0;
      if (creatorAmountCents <= 0) continue;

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
          campaignId: invoice.campaignId,
          creatorAmountCents,
        },
        "Payout released to creator",
      );

      results.push({
        payoutId: payout.id,
        transferId: transfer.id,
        creatorAmount: creatorAmountCents,
      });
    }

    return { released: results };
  });
