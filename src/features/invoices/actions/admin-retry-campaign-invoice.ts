"use server";

import { z } from "zod";
import { issueCampaignInvoice } from "@/features/campaigns/activate";
import {
  claimCampaignInvoiceWrite,
  getCampaignForActivation,
  releaseCampaignInvoiceWrite,
} from "@/features/campaigns/db";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { getLatestInvoiceForCampaign } from "@/features/invoices/db";
import { dueDateFor } from "@/features/invoices/payment-terms";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const INVOICE_BEING_ISSUED_MESSAGE =
  "The brand invoice is already being issued. Try again in a moment.";

const schema = z.object({ campaignId: z.string().min(1) });

export const adminRetryCampaignInvoiceAction = adminActionClient
  .inputSchema(schema)
  .action(async ({ parsedInput: { campaignId } }) => {
    const campaign = await getCampaignForActivation(campaignId);
    if (!campaign) throw new ActionError("Campaign not found");
    if (campaign.status === "draft") {
      throw new ActionError("Activate the campaign to create its invoice");
    }

    if (isCampaignLocked(campaign)) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }

    const claimedAt = new Date();
    if (!(await claimCampaignInvoiceWrite(campaignId, "issued", claimedAt))) {
      throw new ActionError(INVOICE_BEING_ISSUED_MESSAGE);
    }
    let result: Awaited<ReturnType<typeof issueCampaignInvoice>>;
    try {
      const existing = await currentInvoice(campaignId);
      if (existing && existing.stripeInvoiceStatus !== "draft") {
        throw new ActionError("Campaign already has an invoice");
      }
      const dueDate = dueDateFor(campaign, campaign.brand);
      result = await issueCampaignInvoice(campaignId, dueDate, claimedAt);
    } finally {
      await releaseCampaignInvoiceWrite(campaignId, claimedAt);
    }
    if (result.kind === "failed") {
      throw new ActionError(result.reason);
    }

    logger.info(
      { campaignId, invoiceId: result.invoice.id },
      "Campaign invoice retried",
    );
    return { id: result.invoice.id };
  });

async function currentInvoice(campaignId: string) {
  const latest = await getLatestInvoiceForCampaign(campaignId);
  if (latest?.stripeInvoiceStatus !== "draft") return latest;
  return await syncInvoiceFromStripe(latest.stripeInvoiceId);
}
