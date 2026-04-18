"use server";

import { revalidatePath } from "next/cache";
import { updateChannelSchema } from "@/features/channels/schema";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminUpdateChannelAction = adminActionClient
  .inputSchema(updateChannelSchema)
  .action(async ({ parsedInput: { id, ...data } }) => {
    const existing = await db.channel.findUnique({
      where: { id },
      select: { creator: { select: { organizationId: true } } },
    });

    if (!existing) {
      throw new ActionError("Channel not found");
    }

    const updated = await db.channel.update({
      where: { id },
      data: {
        ...(data.platform !== undefined && { platform: data.platform }),
        ...(data.handle !== undefined && { handle: data.handle }),
        ...(data.url !== undefined && { url: data.url || null }),
        ...(data.followerCount !== undefined && {
          followerCount: data.followerCount,
        }),
      },
    });

    logger.info({ channelId: id }, "Channel updated");

    revalidatePath(`/admin/creators/${existing.creator.organizationId}`);

    return { success: true, channelId: updated.id };
  });
