"use server";

import { z } from "zod";
import { deleteCampaignsByOrganizationId } from "@/db/campaigns";
import {
  deleteOrganizationById,
  getOrganizationById,
  getOrganizationBySlug,
  updateOrganization,
} from "@/db/organizations";
import { ActionError, adminActionClient } from "../client";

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
