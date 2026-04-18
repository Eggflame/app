"use server";

import { revalidatePath } from "next/cache";
import { createChannelSchema } from "@/features/channels/schema";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminCreateChannelAction = adminActionClient
  .inputSchema(createChannelSchema)
  .action(async ({ parsedInput }) => {
    const creator = await db.creator.findUnique({
      where: { id: parsedInput.creatorId },
      select: { id: true, organizationId: true },
    });

    if (!creator) {
      throw new ActionError("Creator not found");
    }

    const channel = await db.channel.create({
      data: {
        creatorId: creator.id,
        platform: parsedInput.platform,
        handle: parsedInput.handle,
        url: parsedInput.url || null,
        followerCount: parsedInput.followerCount ?? null,
      },
    });

    logger.info(
      { channelId: channel.id, creatorId: creator.id },
      "Channel created",
    );

    revalidatePath(`/admin/creators/${creator.organizationId}`);

    return { success: true, channelId: channel.id };
  });
