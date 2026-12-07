"use server";

import { z } from "zod";
import {
  getAdminCampaignById,
  setCampaignArchivedAt,
} from "@/features/campaigns/db";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminSetCampaignArchivedAction = adminActionClient
  .inputSchema(
    z.object({
      campaignId: z.string(),
      archived: z.boolean(),
      archivedAt: z.date().optional(),
    }),
  )
  .action(async ({ parsedInput }) => {
    const campaign = await getAdminCampaignById(parsedInput.campaignId);
    if (!campaign) {
      throw new ActionError("Campaign not found");
    }
    if (campaign.status === "draft") {
      throw new ActionError("Drafts cannot be archived. Delete them instead.");
    }

    const archivedAt = parsedInput.archived ? new Date() : null;
    const count = await setCampaignArchivedAt(
      campaign.id,
      archivedAt,
      parsedInput.archivedAt,
    );
    if (count === 0) {
      throw new ActionError(
        parsedInput.archived
          ? "Campaign is already archived"
          : "Campaign changed since it was archived. Refresh and try again.",
      );
    }
    return { id: campaign.id, archivedAt };
  });
