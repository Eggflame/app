"use server";

import { z } from "zod";
import { resolveChannelUrl } from "@/features/creators/channel-url";
import {
  createChannels,
  deleteChannelsByIds,
  getCreatorWithChannelIds,
  updateChannel,
} from "@/features/creators/db";
import { channelEntrySchema } from "@/features/creators/schema";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const updateCreatorChannelsSchema = z.object({
  organizationId: z.string(),
  channels: z.array(channelEntrySchema),
});

export const adminUpdateCreatorChannelsAction = adminActionClient
  .inputSchema(updateCreatorChannelsSchema)
  .action(async ({ parsedInput }) => {
    const { organizationId, channels } = parsedInput;

    const creator = await getCreatorWithChannelIds(organizationId);
    if (!creator) {
      throw new ActionError("Creator not found");
    }

    const submittedIds = new Set(channels.flatMap((c) => (c.id ? [c.id] : [])));
    const toDelete = creator.channels.flatMap((c) =>
      submittedIds.has(c.id) ? [] : [c.id],
    );

    const toCreate = channels.filter((c) => !c.id);
    const toUpdate = channels.filter((c): c is typeof c & { id: string } =>
      Boolean(c.id),
    );

    if (toDelete.length) {
      await deleteChannelsByIds(toDelete);
    }
    const resolveUrl = (c: z.infer<typeof channelEntrySchema>) =>
      resolveChannelUrl(c.platform, c.handle, c.url);

    await Promise.all(
      toUpdate.map((c) =>
        updateChannel(c.id, {
          platform: c.platform,
          handle: c.handle,
          url: resolveUrl(c),
          followerCount:
            typeof c.followerCount === "number" ? c.followerCount : null,
        }),
      ),
    );
    if (toCreate.length) {
      await createChannels(
        toCreate.map((c) => ({
          creatorId: creator.id,
          platform: c.platform,
          handle: c.handle,
          url: resolveUrl(c),
          followerCount:
            typeof c.followerCount === "number" ? c.followerCount : null,
        })),
      );
    }

    return { success: true };
  });
