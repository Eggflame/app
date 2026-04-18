"use server";

import { z } from "zod";
import { platformEntrySchema } from "@/features/organizations/schemas";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const updateCreatorSettingsSchema = z.object({
  organizationId: z.string(),
  platformMetadata: z.array(platformEntrySchema),
  payoutMode: z.enum(["auto", "manual"]),
});

export const adminUpdateCreatorSettingsAction = adminActionClient
  .inputSchema(updateCreatorSettingsSchema)
  .action(async ({ parsedInput }) => {
    const { organizationId, platformMetadata, payoutMode } = parsedInput;

    const creator = await db.creator.findUnique({
      where: { organizationId },
    });
    if (!creator) {
      throw new ActionError("Creator not found");
    }

    await db.creator.update({
      where: { id: creator.id },
      data: {
        platformMetadata,
        payoutMode,
      },
    });

    return { success: true };
  });
