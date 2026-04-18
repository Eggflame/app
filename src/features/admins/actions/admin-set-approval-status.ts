"use server";

import { z } from "zod";
import {
  getOrganizationById,
  updateOrganization,
} from "@/features/organizations/db";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const setApprovalStatusSchema = z.object({
  organizationId: z.string(),
  status: z.enum(["approved", "rejected"]),
});

export const adminSetApprovalStatusAction = adminActionClient
  .inputSchema(setApprovalStatusSchema)
  .action(async ({ parsedInput }) => {
    const org = await getOrganizationById(parsedInput.organizationId);

    if (!org) {
      throw new ActionError("Organization not found");
    }

    await updateOrganization(parsedInput.organizationId, {
      approvalStatus: parsedInput.status,
    });

    logger.info(
      `Approval status set to ${parsedInput.status} for org ${parsedInput.organizationId}`,
    );

    return { success: true };
  });
