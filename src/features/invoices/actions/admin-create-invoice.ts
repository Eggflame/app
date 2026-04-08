"use server";

import { PLATFORM_FEE_PERCENT } from "@/consts";
import { getAdminCampaignWithDeliverables } from "@/features/campaigns/db";
import { createInvoiceRecord } from "@/features/invoices/db";
import { createInvoiceSchema } from "@/features/invoices/schemas";
import { createStripeInvoice } from "@/features/invoices/stripe";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminCreateInvoiceAction = adminActionClient
  .inputSchema(createInvoiceSchema)
  .action(async ({ parsedInput }) => {
    const { campaignId, amount, description, dueDate } = parsedInput;

    const campaign = await getAdminCampaignWithDeliverables(campaignId);
    if (!campaign) {
      throw new ActionError("Campaign not found");
    }

    if (!campaign.brand) {
      throw new ActionError("Campaign has no brand assigned");
    }
    if (!campaign.brand.stripeCustomerId) {
      throw new ActionError("Brand does not have a Stripe customer set up");
    }

    if (!campaign.creator) {
      throw new ActionError("Campaign has no creator assigned");
    }
    if (!campaign.creator.stripeAccountId) {
      throw new ActionError("Creator does not have a Stripe account set up");
    }

    const amountCents = Math.round(amount * 100);
    const invoiceDescription =
      description || `Invoice for campaign: ${campaign.name}`;

    const stripeInvoice = await createStripeInvoice({
      stripeCustomerId: campaign.brand.stripeCustomerId,
      amountCents,
      description: invoiceDescription,
      dueDate,
    });

    const invoice = await createInvoiceRecord({
      stripeInvoiceId: stripeInvoice.id,
      platformFeeRate: PLATFORM_FEE_PERCENT,
      brandId: campaign.brand.id,
      campaignId,
    });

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
