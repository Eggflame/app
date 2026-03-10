"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { deleteCampaignsByOrganizationId } from "@/features/campaigns/db";
import {
  createOrganization,
  deleteOrganizationById,
  updateOrganization,
} from "@/features/organizations/db";
import {
  getOrganizationById,
  getOrganizationBySlug,
} from "@/features/organizations/db";
import { createOrganizationSchema } from "@/features/organizations/schemas/admin";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/server-actions";

const updateOrganizationSchema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

export const adminUpdateOrganizationAction = adminActionClient
  .inputSchema(updateOrganizationSchema)
  .action(async ({ parsedInput }) => {
    const existing = await getOrganizationById(parsedInput.id);

    if (!existing) {
      throw new ActionError("Organization not found");
    }

    // Check slug uniqueness if changed
    if (parsedInput.slug !== existing.slug) {
      const slugTaken = await getOrganizationBySlug(parsedInput.slug);
      if (slugTaken) {
        throw new ActionError("Slug is already taken");
      }
    }

    const updated = await updateOrganization(parsedInput.id, {
      name: parsedInput.name,
      slug: parsedInput.slug,
    });

    return updated;
  });

export const adminDeleteOrganizationAction = adminActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput }) => {
    const org = await getOrganizationById(parsedInput.id);

    if (!org) {
      throw new ActionError("Organization not found");
    }

    await deleteCampaignsByOrganizationId(parsedInput.id);
    await deleteOrganizationById(parsedInput.id);

    return { type: org.type };
  });

export const adminCreateOrganizationAction = adminActionClient
  .inputSchema(createOrganizationSchema)
  .action(
    async ({ parsedInput: { name, slug, type, ownerEmail, ownerName } }) => {
      const existingOrganization = await getOrganizationBySlug(slug);

      if (existingOrganization) {
        throw new ActionError("Organization already exists");
      }

      logger.info(`Creating organization ${name} with owner ${ownerEmail}`);
      const organization = await createOrganization({ name, slug, type });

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

      await auth.api.sendVerificationOTP({
        body: {
          email: ownerEmail,
          type: "sign-in",
        },
        headers: await headers(),
      });

      return {
        success: true,
        orgId: organization.id,
      };
    },
  );
