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

    await db.$transaction(async (tx) => {
      await tx.campaign.deleteMany({ where: { brandId: parsedInput.id } });
      await tx.organization.delete({ where: { id: parsedInput.id } });
    });

    return { type: org.type };
  });
