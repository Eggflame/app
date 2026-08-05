"use server";

import {
  creatorOwnsChannel,
  getDeliverablePublicationContext,
  markDeliverablePublished,
} from "@/features/deliverables/db";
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

    const channelId = ctx.channelId ?? parsedInput.channelId ?? null;
    if (!channelId) {
      throw new ActionError(
        "Select the channel this deliverable was published on.",
      );
    }

    if (channelId !== ctx.channelId) {
      const owned = await creatorOwnsChannel(channelId, ctx.creatorId);
      if (!owned) {
        throw new ActionError("That channel does not belong to this creator.");
      }
    }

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
