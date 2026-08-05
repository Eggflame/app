"use server";

import {
  creatorOwnsChannel,
  getDeliverablePublicationContext,
  markDeliverablePublished,
} from "@/features/deliverables/db";
import { markDeliverablePublishedSchema } from "@/features/deliverables/schema";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminMarkDeliverablePublishedAction = adminActionClient
  .inputSchema(markDeliverablePublishedSchema)
  .action(async ({ parsedInput }) => {
    const ctx = await getDeliverablePublicationContext(
      parsedInput.deliverableId,
    );
    if (!ctx) throw new ActionError("Deliverable not found");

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

    const publishedAt = new Date();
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
