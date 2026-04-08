"use server";

import {
  getInvoiceById,
  updateInvoiceTransfer,
} from "@/features/invoices/db";
import { releasePayoutSchema } from "@/features/invoices/schemas";
import {
  createStripeTransfer,
  getStripeInvoice,
} from "@/features/invoices/stripe";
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

    if (invoice.stripeTransferId) {
      throw new ActionError(
        "Payout has already been released for this invoice",
      );
    }

    // Verify invoice is paid on Stripe
    const stripeInvoice = await getStripeInvoice(invoice.stripeInvoiceId);
    if (stripeInvoice.status !== "paid") {
      throw new ActionError(
        `Invoice is not paid yet (status: ${stripeInvoice.status})`,
      );
    }

    // Calculate creator amount
    const totalAmountCents = stripeInvoice.amount_paid;
    const platformFeeCents = Math.round(
      totalAmountCents * (invoice.platformFeeRate / 100),
    );
    const creatorAmountCents = totalAmountCents - platformFeeCents;

    const creator = invoice.campaign.creator;
    if (!creator?.stripeAccountId) {
      throw new ActionError("Creator does not have a Stripe account");
    }

    // Create the transfer
    const transfer = await createStripeTransfer({
      amountCents: creatorAmountCents,
      stripeAccountId: creator.stripeAccountId,
      invoiceId: invoice.id,
    });

    // Update our mapping
    await updateInvoiceTransfer(invoice.id, transfer.id);

    logger.info(
      {
        invoiceId: invoice.id,
        transferId: transfer.id,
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
