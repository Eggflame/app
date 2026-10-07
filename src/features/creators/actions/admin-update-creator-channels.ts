"use server";

import { z } from "zod";
import { getCreatorWithChannelIds } from "@/features/creators/db";
import { channelEntrySchema } from "@/features/creators/schema";
import { syncCreatorChannels } from "@/features/creators/sync-channels";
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

    await syncCreatorChannels(creator, channels);

    return { success: true };
  });
