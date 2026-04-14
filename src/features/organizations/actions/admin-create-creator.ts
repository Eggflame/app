"use server";

import { headers } from "next/headers";
import {
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/organizations/db";
import { createCreatorSchema } from "@/features/organizations/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminCreateCreatorAction = adminActionClient
  .inputSchema(createCreatorSchema)
  .action(
    async ({
      parsedInput: { name, slug, ownerEmail, ownerName, platformMetadata },
    }) => {
      const existingOrganization = await getOrganizationBySlug(slug);

      if (existingOrganization) {
        throw new ActionError("Organization already exists");
      }

      const result = await auth.api.createUser({
        body: {
          email: ownerEmail,
          name: ownerName,
          role: "user",
        },
        headers: await headers(),
      });

      if (!result.user) {
        throw new ActionError("Failed to create user");
      }

      logger.info(`Creating creator ${name} with owner ${ownerEmail}`);
      const organization = await auth.api.createOrganization({
        body: {
          name,
          slug,
          userId: result.user.id,
          type: "creator",
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      if (platformMetadata && platformMetadata.length > 0) {
        await updateOrganization(organization.id, {
          platformMetadata: platformMetadata,
        });
      }

      logger.info(`Creator created with ID ${organization.id}`);

      await auth.api.signInMagicLink({
        body: {
          email: ownerEmail,
          callbackURL: "/set-password",
        },
        headers: await headers(),
      });

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );
