"use server";

import { z } from "zod";
import {
  createLineItem,
  deleteLineItem,
  getLineItemById,
  updateCampaignFee,
  updateLineItem,
} from "@/features/campaigns/db";
import {
  createLineItemSchema,
  updateCampaignFeeSchema,
  updateLineItemSchema,
} from "@/features/campaigns/schema";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

async function requireDraftCampaign(campaignId: string) {
  const campaign = await db.campaign.findUnique({
    where: { id: campaignId },
    select: { status: true },
  });

  if (!campaign) {
    throw new ActionError("Campaign not found");
  }

  if (campaign.status !== "draft") {
    throw new ActionError(
      "Line items can only be modified while the campaign is in draft status",
    );
  }

  return campaign;
}

export const adminAddLineItemAction = adminActionClient
  .inputSchema(
    createLineItemSchema.extend({
      campaignId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { campaignId, ...data } = parsedInput;

    await requireDraftCampaign(campaignId);

    const lineItem = await createLineItem(campaignId, data);
    return { lineItem };
  });

export const adminUpdateLineItemAction = adminActionClient
  .inputSchema(
    updateLineItemSchema.extend({
      lineItemId: z.string(),
      campaignId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { lineItemId, campaignId, ...data } = parsedInput;

    await requireDraftCampaign(campaignId);

    const existing = await getLineItemById(lineItemId);
    if (!existing || existing.campaignId !== campaignId) {
      throw new ActionError("Line item not found");
    }

    const lineItem = await updateLineItem(lineItemId, data);
    return { lineItem };
  });

export const adminDeleteLineItemAction = adminActionClient
  .inputSchema(
    z.object({
      lineItemId: z.string(),
      campaignId: z.string(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const { lineItemId, campaignId } = parsedInput;

    await requireDraftCampaign(campaignId);

    const existing = await getLineItemById(lineItemId);
    if (!existing || existing.campaignId !== campaignId) {
      throw new ActionError("Line item not found");
    }

    await deleteLineItem(lineItemId);
    return { success: true };
  });

export const adminUpdateCampaignFeeAction = adminActionClient
  .inputSchema(updateCampaignFeeSchema)
  .action(async ({ parsedInput }) => {
    const { campaignId, platformFeeAmount } = parsedInput;

    await requireDraftCampaign(campaignId);

    const campaign = await updateCampaignFee(
      campaignId,
      Math.round(platformFeeAmount * 100),
    );
    return { campaign };
  });
