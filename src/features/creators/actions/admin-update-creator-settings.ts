"use server";

import { updateUser } from "@/features/auth/db";
import {
  getCreatorByOrganizationId,
  getCreatorOwner,
  updateCreatorSettings,
} from "@/features/creators/db";
import { updateCreatorSettingsSchema } from "@/features/creators/schema";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminUpdateCreatorSettingsAction = adminActionClient
  .inputSchema(updateCreatorSettingsSchema)
  .action(async ({ parsedInput }) => {
    const { organizationId, payoutMode, taxCountry, ownerName } = parsedInput;

    const creator = await getCreatorByOrganizationId(organizationId);
    if (!creator) {
      throw new ActionError("Creator not found");
    }

    if (taxCountry !== undefined && creator.stripeAccountId) {
      throw new ActionError(
        "Country is managed by Stripe once an account exists",
      );
    }

    if (payoutMode !== undefined || taxCountry !== undefined) {
      await updateCreatorSettings(creator.id, {
        ...(payoutMode !== undefined ? { payoutMode } : {}),
        ...(taxCountry !== undefined ? { taxCountry } : {}),
      });
    }

    if (ownerName !== undefined) {
      const owner = await getCreatorOwner(organizationId);
      if (!owner) {
        throw new ActionError("This creator has no owner account yet");
      }
      await updateUser(owner.id, { name: ownerName });
    }

    return { success: true };
  });
