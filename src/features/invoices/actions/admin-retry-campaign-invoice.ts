"use server";

import { addDays } from "date-fns";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import {
  checkPreconditions,
  createCampaignActivationInvoice,
} from "@/features/campaigns/activate";
import { getCampaignForActivation } from "@/features/campaigns/db";
import { getLatestInvoiceForCampaign } from "@/features/invoices/db";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const schema = z.object({ campaignId: z.string().min(1) });

export const adminRetryCampaignInvoiceAction = adminActionClient
  .inputSchema(schema)
  .action(async ({ parsedInput: { campaignId } }) => {
    const campaign = await getCampaignForActivation(campaignId);
    if (!campaign) throw new ActionError("Campaign not found");
    if (campaign.status === "draft") {
      throw new ActionError("Activate the campaign to create its invoice");
    }

    const existing = await getLatestInvoiceForCampaign(campaignId);
    if (existing) {
      throw new ActionError("Campaign already has an invoice");
    }

    const preconditions = checkPreconditions(campaign);
    if (preconditions.kind === "failed") {
      throw new ActionError(preconditions.reason);
    }

    const paymentTerms =
      campaign.brand.paymentTerms ?? DEFAULT_PAYMENT_TERMS_DAYS;
    const dueDate = addDays(new Date(), paymentTerms);

    const invoice = await createCampaignActivationInvoice(
      {
        id: campaign.id,
        brandId: campaign.brandId,
        currency: campaign.currency,
        name: campaign.name,
        referenceId: campaign.referenceId,
        stripeCustomerId: preconditions.stripeCustomerId,
        amountCents: preconditions.totalAmountCents,
      },
      { dueDate, autoFinalize: campaign.brand.autoFinalizeInvoices },
    );

    logger.info(
      { campaignId, invoiceId: invoice.id },
      "Campaign invoice retried",
    );
    revalidatePath("/admin", "layout");
    return { id: invoice.id };
  });
