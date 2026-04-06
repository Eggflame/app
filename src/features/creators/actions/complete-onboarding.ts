"use server";

import { headers } from "next/headers";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { auth } from "@/lib/auth";
import { ActionError, creatorActionClient } from "@/lib/safe-action";

export const completeOnboardingAction = creatorActionClient.action(
  async ({ ctx }) => {
    if (!ctx.organization.stripeAccountId) {
      throw new ActionError("No Stripe account found.");
    }

    const stripeAccountStatus = await getStripeAccountStatus(
      ctx.organization.stripeAccountId,
    );

    if (!stripeAccountStatus.isDetailsSubmitted) {
      throw new ActionError("Stripe account details not submitted.");
    }

    // Mark the org as onboarding complete
    await auth.api.updateOrganization({
      body: {
        organizationId: ctx.organization.id,
        data: {
          onboardingComplete: true,
        },
      },
      headers: await headers(),
    });

    return { success: true };
  },
);
