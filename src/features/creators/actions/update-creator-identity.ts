"use server";

import { headers } from "next/headers";
import { creatorIdentitySchema } from "@/features/creators/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

export const updateCreatorIdentityAction = creatorActionClient
  .inputSchema(creatorIdentitySchema)
  .action(async ({ parsedInput, ctx }) => {
    const { niche, bio, websiteUrl } = parsedInput;
    const { organization } = ctx;

    try {
      await auth.api.updateOrganization({
        body: {
          organizationId: organization.id,
          data: {
            metadata: {
              niche,
              bio: bio || "",
              websiteUrl: websiteUrl || "",
            },
          },
        },
        headers: await headers(),
      });
      logger.info(`Creator identity updated for org ${organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to update creator identity");
      throw new ActionError("Failed to save your creator profile details.");
    }
  });
