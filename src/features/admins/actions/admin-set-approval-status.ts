"use server";

import { z } from "zod";
import {
  getOrganizationById,
  updateOrganization,
} from "@/features/admins/db";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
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

    // Onboarding gate: a creator org cannot be approved until its Stripe
    // Connect account is verified. Tax fields are not part of the gate —
    // individuals without a tax ID are accepted. Brand and Platform org
    // approvals are unaffected.
    if (parsedInput.status === "approved") {
      const creator = await db.creator.findUnique({
        where: { organizationId: parsedInput.organizationId },
        select: { stripeVerified: true },
      });

      if (creator && !creator.stripeVerified) {
        throw new ActionError(
          "Cannot approve creator: Stripe Connect account is not yet verified.",
        );
      }
    }

    await updateOrganization(parsedInput.organizationId, {
      approvalStatus: parsedInput.status,
    });

    logger.info(
      `Approval status set to ${parsedInput.status} for org ${parsedInput.organizationId}`,
    );

    return { success: true };
  });
