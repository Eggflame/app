"use server";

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

    const resolved = resolveChannelForPostUrl(
      parsedInput.publishedUrl,
      ctx.channels,
    ).channelId;

    let channelId: string | null;
    if (ctx.publishedAt) {
      channelId = resolved ?? ctx.channelId;
    } else if (parsedInput.channelId) {
      const owned = await creatorOwnsChannel(
        parsedInput.channelId,
        ctx.creatorId,
      );
      if (!owned) {
        throw new ActionError("That channel does not belong to this creator.");
      }
      channelId = parsedInput.channelId;
    } else {
      channelId = resolved;
    }

    if (!ctx.publishedAt && !channelId) {
      throw new ActionError("Pick a channel for this post");
    }

    const publishedAt = ctx.publishedAt ?? new Date();
    await markDeliverablePublished(parsedInput.deliverableId, {
      publishedUrl: parsedInput.publishedUrl,
      publishedAt,
      ...(channelId ? { channelId } : {}),
    });

    return {
      deliverableId: parsedInput.deliverableId,
      publishedUrl: parsedInput.publishedUrl,
      publishedAt,
      channelId,
    };
  });
