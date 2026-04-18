"use server";

import { z } from "zod";
import {
  getOrganizationById,
  getOrganizationBySlug,
  updateOrganization,
} from "@/features/organizations/db";
import { ActionError, adminActionClient } from "@/lib/safe-action";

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
