"use server";

import { getCreatorChannels } from "@/features/creator-app/db";
import { channelsSchema } from "@/features/creator-app/schema";
import { getCreatorWithChannelIds } from "@/features/creators/db";
import { syncCreatorChannels } from "@/features/creators/sync-channels";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

export const updateChannelsAction = creatorActionClient
  .inputSchema(channelsSchema)
  .action(async ({ parsedInput, ctx }) => {
    const creator = await getCreatorWithChannelIds(ctx.organization.id);
    if (!creator) {
      throw new ActionError("Creator not found");
    }
    await syncCreatorChannels(creator, parsedInput.channels);
    return { channels: await getCreatorChannels(creator.id) };
  });
