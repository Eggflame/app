"use server";

import {
  getCreatorByOrganizationId,
  updateCreatorSettings,
} from "@/features/creators/db";
import { updateCreatorSettingsSchema } from "@/features/creators/schema";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminUpdateCreatorSettingsAction = adminActionClient
  .inputSchema(updateCreatorSettingsSchema)
  .action(async ({ parsedInput }) => {
    const { organizationId, payoutMode } = parsedInput;

    const creator = await getCreatorByOrganizationId(organizationId);
    if (!creator) {
      throw new ActionError("Creator not found");
    }

    await updateCreatorSettings(creator.id, { payoutMode });

    return { success: true };
  });
