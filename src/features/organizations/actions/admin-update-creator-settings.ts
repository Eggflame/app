"use server";

import { z } from "zod";
import {
  getOrganizationById,
  updateOrganization,
} from "@/features/organizations/db";
import { platformEntrySchema } from "@/features/organizations/schemas";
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

    const organization = await getOrganizationById(organizationId);
    if (!organization) {
      throw new ActionError("Organization not found");
    }

    if (organization.type !== "creator") {
      throw new ActionError("Organization is not a creator");
    }

    await updateOrganization(organizationId, {
      platformMetadata,
      payoutMode,
    });

    return { success: true };
  });
