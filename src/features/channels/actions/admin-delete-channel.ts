"use server";

import { revalidatePath } from "next/cache";
import { deleteChannelSchema } from "@/features/channels/schema";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminDeleteChannelAction = adminActionClient
  .inputSchema(deleteChannelSchema)
  .action(async ({ parsedInput: { id } }) => {
    const existing = await db.channel.findUnique({
      where: { id },
      select: { creator: { select: { organizationId: true } } },
    });

    if (!existing) {
      throw new ActionError("Channel not found");
    }

    await db.channel.delete({ where: { id } });

    logger.info({ channelId: id }, "Channel deleted");

    revalidatePath(`/admin/creators/${existing.creator.organizationId}`);

    return { success: true };
  });
