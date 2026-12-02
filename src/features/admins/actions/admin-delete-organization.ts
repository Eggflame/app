"use server";

import { z } from "zod";
import {
  canDeleteOrganization,
  deleteOrganizationCascade,
  getOrganizationById,
} from "@/features/admins/db";
import {
  getBrandByOrganizationId,
  getCreatorByOrganizationId,
} from "@/lib/organization";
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

    const [brand, creator] = await Promise.all([
      getBrandByOrganizationId(parsedInput.id),
      getCreatorByOrganizationId(parsedInput.id),
    ]);

    await deleteOrganizationCascade({
      organizationId: parsedInput.id,
      brandId: brand?.id,
      creatorId: creator?.id,
    });

    return { type: brand ? "brand" : creator ? "creator" : null };
  });
