"use server";

import { headers } from "next/headers";
import { updateOrganizationProfileSchema } from "@/features/organizations/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, authActionClient } from "@/lib/server-actions";

export const updateOrganizationProfileAction = authActionClient
  .inputSchema(updateOrganizationProfileSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { organizationId, name, slug, type, ...rest } = parsedInput;
    const { organization } = ctx;

    if (organization.id !== organizationId) {
      throw new ActionError(
        "You are not authorized to update this organization",
      );
    }

    try {
      await auth.api.updateOrganization({
        body: {
          organizationId,
          data: {
            name,
            slug,
            type,
            onboardingComplete: true,
            metadata: {
              ...rest,
            },
          },
        },
        headers: await headers(),
      });
    } catch (error: unknown) {
      throw new ActionError(
        error instanceof Error
          ? error.message
          : "Something went wrong while updating organization profile",
      );
    }
    logger.info("Organization profile updated successfully");
  });
