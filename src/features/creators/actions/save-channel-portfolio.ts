"use server";

import { channelPortfolioSchema } from "@/features/creators/schemas";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

export const saveChannelPortfolioAction = creatorActionClient
  .inputSchema(channelPortfolioSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { accounts } = parsedInput;
    const { organization } = ctx;

    try {
      const validChannels = accounts.filter(
        (acc) => acc.platform && (acc.username || acc.profileUrl),
      );

      // Clean existing channels maybe? Or just add. Let's delete existing first so we don't end up with duplicates if they submit multiple times.
      await db.channel.deleteMany({
        where: { organizationId: organization.id },
      });

      if (validChannels.length > 0) {
        await db.channel.createMany({
          data: validChannels.map((acc) => ({
            organizationId: ctx.organization.id,
            platform: acc.platform,
            handle: acc.username || null,
            url: acc.profileUrl || null,
          })),
        });
      }

      logger.info(`Channel portfolio saved for org ${organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to save channel portfolio");
      throw new ActionError("Failed to save your channel portfolio.");
    }
  });
