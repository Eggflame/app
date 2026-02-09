"use server";

import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";
import { z } from "zod";
import { ActionError, adminActionClient } from "./client";

const createOrganizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  type: z.enum(["brand", "creator"]),
  ownerEmail: z.email("Invalid email address"),
  ownerName: z.string().min(2, "Owner name must be at least 2 characters"),
});

export const createOrganizationWithOwner = adminActionClient
  .inputSchema(createOrganizationSchema)
  .action(
    async ({ parsedInput: { name, slug, type, ownerEmail, ownerName } }) => {
      const existingOrganization = await prisma.organization.findUnique({
        where: {
          slug,
        },
      });

      if (existingOrganization) {
        throw new ActionError("Organization already exists");
      }

      logger.info(`Creating organization ${name} with owner ${ownerEmail}`);
      const organization = await prisma.organization.create({
        data: {
          name,
          slug,
          type,
          createdAt: new Date(),
        },
      });

      if (!organization) {
        throw new ActionError("Failed to create organization");
      }

      logger.info(`Organization created with ID ${organization.id}`);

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

      const member = await auth.api.addMember({
        body: {
          userId: result.user.id,
          organizationId: organization.id,
          role: "owner",
        },
        headers: await headers(),
      });

      if (!member) {
        throw new ActionError("Failed to add member");
      }

      logger.info(
        `User ${ownerEmail} added to organization ${organization.id}`,
      );

      await auth.api.signInMagicLink({
        body: {
          email: ownerEmail,
          callbackURL: `/onboarding/user`,
        },
        headers: await headers(),
      });

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );
