"use server";

import { headers } from "next/headers";
import { getOrganizationBySlug } from "@/features/organizations/db";
import { createOrganizationSchema } from "@/features/organizations/schemas";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminCreateOrganizationAction = adminActionClient
  .inputSchema(createOrganizationSchema)
  .action(
    async ({
      parsedInput: { name, slug, type: _type, ownerEmail, ownerName },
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

      logger.info(`Creating organization ${name} with owner ${ownerEmail}`);
      const organization = await auth.api.createOrganization({
        body: {
          name,
          slug,
          userId: result.user.id,
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      logger.info(`Organization created with ID ${organization.id}`);

      logger.info(
        `User ${ownerEmail} added to organization ${organization.id}`,
      );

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
