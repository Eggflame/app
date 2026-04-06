"use server";

import { z } from "zod";
import { deleteCampaignsByOrganizationId } from "@/features/campaigns/db";
import {
  deleteOrganizationById,
  getOrganizationById,
} from "@/features/organizations/db";
import { ActionError, adminActionClient } from "@/lib/safe-action";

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
