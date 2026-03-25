"use server";

import { PLATFORM_FEE_PERCENT } from "@/consts";
import {
  createInvoiceRecord,
  getInvoiceById,
  updateInvoiceTransfer,
} from "@/features/invoices/db";
import {
  createInvoiceSchema,
  releasePayoutSchema,
} from "@/features/invoices/schema";
import {
  createStripeInvoice,
  createStripeTransfer,
  getStripeInvoice,
} from "@/features/invoices/stripe";
import { getOrganizationById } from "@/features/organizations/db";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/server-actions";

export const adminCreateInvoiceAction = adminActionClient
  .inputSchema(createInvoiceSchema)
  .action(async ({ parsedInput }) => {
    const { brandId, creatorId, amount, campaignId, description, dueDate } =
      parsedInput;

    // Validate brand
    const brand = await getOrganizationById(brandId);
    if (!brand || brand.type !== "brand") {
      throw new ActionError("Brand organization not found");
    }
    if (!brand.stripeCustomerId) {
      throw new ActionError("Brand does not have a Stripe customer set up");
    }

    // Validate creator
    const creator = await getOrganizationById(creatorId);
    if (!creator || creator.type !== "creator") {
      throw new ActionError("Creator organization not found");
    }
    if (!creator.stripeAccountId) {
      throw new ActionError(
        "Creator does not have a Stripe account set up",
      );
    }

    const amountCents = Math.round(amount * 100);

    const invoiceDescription =
      description || `Invoice for ${creator.name} — Campaign work`;

    // Create and finalize the Stripe invoice
    const stripeInvoice = await createStripeInvoice({
      stripeCustomerId: brand.stripeCustomerId,
      amountCents,
      description: invoiceDescription,
      dueDate,
    });

    // Store the thin mapping
    const invoice = await createInvoiceRecord({
      stripeInvoiceId: stripeInvoice.id,
      platformFeeRate: PLATFORM_FEE_PERCENT,
      brandId,
      creatorId,
      campaignId: campaignId || undefined,
    });

    logger.info(
      {
        invoiceId: invoice.id,
        stripeInvoiceId: stripeInvoice.id,
        brandId,
        creatorId,
      },
      "Invoice created and sent to brand",
    );

    return { id: invoice.id, stripeInvoiceId: stripeInvoice.id };
  });

export const adminReleasePayoutAction = adminActionClient
  .inputSchema(releasePayoutSchema)
  .action(async ({ parsedInput }) => {
    const { invoiceId } = parsedInput;

    const invoice = await getInvoiceById(invoiceId);
    if (!invoice) {
      throw new ActionError("Invoice not found");
    }

    if (invoice.stripeTransferId) {
      throw new ActionError("Payout has already been released for this invoice");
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

    if (!invoice.creator.stripeAccountId) {
      throw new ActionError("Creator does not have a Stripe account");
    }

    // Create the transfer
    const transfer = await createStripeTransfer({
      amountCents: creatorAmountCents,
      stripeAccountId: invoice.creator.stripeAccountId,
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
