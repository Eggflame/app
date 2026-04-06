"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { ActionError, brandActionClient } from "@/lib/safe-action";

export const completeBrandOnboardingAction = brandActionClient.action(
  async ({ ctx }) => {
    try {
      await auth.api.updateOrganization({
        body: {
          organizationId: ctx.organization.id,
          data: {
            onboardingComplete: true,
            approvalStatus: "pending",
          },
        },
        headers: await headers(),
      });

      logger.info(`Brand onboarding completed for org ${ctx.organization.id}`);
      return { success: true };
    } catch (error: unknown) {
      logger.error({ err: error }, "Failed to complete brand onboarding");
      throw new ActionError("Failed to complete onboarding.");
    }
  },
);
