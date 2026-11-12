"use server";

import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import {
  creatorOwnsChannel,
  getDeliverablePublicationContext,
  markDeliverablePublished,
} from "@/features/deliverables/db";
import { resolveChannelForPostUrl } from "@/features/deliverables/post-url";
import { markDeliverablePublishedSchema } from "@/features/deliverables/schema";
import { canMarkPublished } from "@/features/deliverables/status";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminMarkDeliverablePublishedAction = adminActionClient
  .inputSchema(markDeliverablePublishedSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverablePublicationContext(
      parsedInput.deliverableId,
    );
    if (!ctx) throw new ActionError("Deliverable not found");
    if (!canMarkPublished({ campaignStatus: ctx.campaignStatus })) {
      throw new ActionError(
        "Publication can only be recorded while the campaign is active or completed.",
      );
    }
    if (
      isCampaignLocked({
        status: ctx.campaignStatus,
        archivedAt: ctx.campaignArchivedAt,
      })
    ) {
      throw new ActionError(LOCKED_CAMPAIGN_MESSAGE);
    }

    if (parsedInput.channelId) {
      const owned = await creatorOwnsChannel(
        parsedInput.channelId,
        ctx.creatorId,
      );
      if (!owned) {
        throw new ActionError("That channel does not belong to this creator.");
      }
    }

    const channelId =
      parsedInput.channelId ??
      resolveChannelForPostUrl(parsedInput.publishedUrl, ctx.channels)
        .channelId;
    if (!channelId) throw new ActionError("Pick a channel for this post");

    const publishedAt = ctx.publishedAt ?? new Date();
    await markDeliverablePublished(parsedInput.deliverableId, {
      publishedUrl: parsedInput.publishedUrl,
      publishedAt,
      channelId,
    });

    return {
      deliverableId: parsedInput.deliverableId,
      publishedUrl: parsedInput.publishedUrl,
      publishedAt,
      channelId,
    };
  });
