"use server";

import { z } from "zod";
import {
  canDeleteOrganization,
  getOrganizationById,
} from "@/features/organizations/db";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";

export const adminDeleteOrganizationAction = adminActionClient
  .inputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput }) => {
    const org = await getOrganizationById(parsedInput.id);

    if (!org) {
      throw new ActionError("Organization not found");
    }

    const { success, message } = await canDeleteOrganization(parsedInput.id);
    if (!success) {
      throw new ActionError(`Cannot delete organization: ${message}`);
    }

    const brand = await db.brand.findUnique({
      where: { organizationId: parsedInput.id },
    });
    const creator = await db.creator.findUnique({
      where: { organizationId: parsedInput.id },
    });

    await db.$transaction(async (tx) => {
      if (brand) {
        await tx.campaign.deleteMany({ where: { brandId: brand.id } });
        await tx.brand.delete({ where: { id: brand.id } });
      }
      if (creator) {
        await tx.creator.delete({ where: { id: creator.id } });
      }
      await tx.organization.delete({ where: { id: parsedInput.id } });
    });

    return { type: brand ? "brand" : creator ? "creator" : null };
  });
