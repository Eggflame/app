"use server";

import { z } from "zod";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "../client";

const updateOrganizationSchema = z.object({
  id: z.string(),
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
});

export const adminUpdateOrganizationAction = adminActionClient
  .inputSchema(updateOrganizationSchema)
  .action(async ({ parsedInput }) => {
    const existing = await db.organization.findUnique({
      where: { id: parsedInput.id },
    });

    if (!existing) {
      throw new ActionError("Organization not found");
    }

    // Check slug uniqueness if changed
    if (parsedInput.slug !== existing.slug) {
      const slugTaken = await db.organization.findUnique({
        where: { slug: parsedInput.slug },
      });
      if (slugTaken) {
        throw new ActionError("Slug is already taken");
      }
    }

    const updated = await db.organization.update({
      where: { id: parsedInput.id },
      data: {
        name: parsedInput.name,
        slug: parsedInput.slug,
      },
    });

    return updated;
  });

export const adminDeleteOrganizationAction = adminActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput }) => {
    const org = await db.organization.findUnique({
      where: { id: parsedInput.id },
      select: { id: true, type: true },
    });

    if (!org) {
      throw new ActionError("Organization not found");
    }

    // Delete campaigns first (no cascade in schema)
    await db.campaign.deleteMany({
      where: {
        OR: [{ brandId: parsedInput.id }, { creatorId: parsedInput.id }],
      },
    });

    // Delete org (members, invitations, channels cascade)
    await db.organization.delete({
      where: { id: parsedInput.id },
    });

    return { type: org.type };
  });
