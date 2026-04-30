"use server";

import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import { createInvoiceRecord } from "@/features/invoices/db";
import { createInvoiceSchema } from "@/features/invoices/schema";
import {
  createStripeInvoice,
  extractStripeInvoiceFields,
} from "@/features/invoices/stripe";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminCreateInvoiceAction = adminActionClient
  .inputSchema(createInvoiceSchema)
  .action(async ({ parsedInput }) => {
    const { campaignId, amount, description, dueDate } = parsedInput;

    const campaign = await getAdminCampaignWithRelations(campaignId);
    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    if (!campaign.brand) {
      throw new ActionError("Campaign has no brand assigned");
    }
    if (!campaign.brand.stripeCustomerId) {
      throw new ActionError("Brand does not have a Stripe customer set up");
    }

    const amountCents = Math.round(amount * 100);
    const invoiceDescription =
      description || `Invoice for campaign: ${campaign.name}`;

    const stripeInvoice = await createStripeInvoice({
      stripeCustomerId: campaign.brand.stripeCustomerId,
      amountCents,
      currency: campaign.currency,
      description: invoiceDescription,
      dueDate,
      idempotencyKey: `invoice-campaign-${campaignId}`,
    });

    let invoice: Awaited<ReturnType<typeof createInvoiceRecord>>;
    try {
      invoice = await createInvoiceRecord({
        stripeInvoiceId: stripeInvoice.id,
        brandId: campaign.brand.id,
        campaignId,
        currency: campaign.currency,
        ...extractStripeInvoiceFields(stripeInvoice),
      });
    } catch (error) {
      logger.error(
        { error, stripeInvoiceId: stripeInvoice.id, campaignId },
        "Stripe invoice created but DB record creation failed — manual reconciliation needed",
      );
      throw error;
    }

    logger.info(
      {
        invoiceId: invoice.id,
        stripeInvoiceId: stripeInvoice.id,
        campaignId,
        brandId: campaign.brand.id,
      },
      "Invoice created and sent to brand",
    );

    return { id: invoice.id, stripeInvoiceId: stripeInvoice.id };
  });
