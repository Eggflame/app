"use server";

import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { updateOrganizationProfileSchema } from "@/lib/validations/organizations";
import { headers } from "next/headers";
import { ActionError, authActionClient } from "./client";

export const updateOrganizationProfileAction = authActionClient
  .inputSchema(updateOrganizationProfileSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { organizationId, name, slug, type, ...rest } = parsedInput;
    const { session } = ctx;

    if (session.activeOrganizationId !== organizationId) {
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
    } catch (error: any) {
      throw new ActionError(
        error.message ||
          "Something went wrong while updating organization profile",
      );
    }
    logger.info("Organization profile updated successfully");
  });
