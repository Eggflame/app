"use server";

import { z } from "zod";
import {
  getAdminCampaignById,
  setCampaignArchivedAt,
} from "@/features/campaigns/db";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminSetCampaignArchivedAction = adminActionClient
  .inputSchema(z.object({ campaignId: z.string(), archived: z.boolean() }))
  .action(async ({ parsedInput }) => {
    const campaign = await getAdminCampaignById(parsedInput.campaignId);
    if (!campaign) {
      throw new ActionError("Campaign not found");
    }
    if (campaign.status === "draft") {
      throw new ActionError("Drafts cannot be archived. Delete them instead.");
    }

    return await setCampaignArchivedAt(
      campaign.id,
      parsedInput.archived ? new Date() : null,
    );
  });
