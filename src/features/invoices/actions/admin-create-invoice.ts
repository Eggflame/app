"use server";

import { PLATFORM_FEE_PERCENT } from "@/consts";
import { createInvoiceRecord } from "@/features/invoices/db";
import { createInvoiceSchema } from "@/features/invoices/schemas";
import { createStripeInvoice } from "@/features/invoices/stripe";
import { getOrganizationById } from "@/features/organizations/db";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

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
      throw new ActionError("Creator does not have a Stripe account set up");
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
