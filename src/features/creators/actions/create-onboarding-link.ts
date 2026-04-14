"use server";

import { logger } from "@/lib/logger";
import { ActionError, creatorActionClient } from "@/lib/safe-action";
import { stripe } from "@/lib/stripe";

export const createOnboardingLinkAction = creatorActionClient.action(
  async ({ ctx }) => {
    const stripeAccountId = ctx.organization.stripeAccountId;

    if (!stripeAccountId) {
      throw new ActionError("No Stripe account found");
    }

    try {
      const accountLink = await stripe.accountLinks.create({
        account: stripeAccountId,
        type: "account_onboarding",
        refresh_url: `${process.env.BETTER_AUTH_URL}/dashboard`,
        return_url: `${process.env.BETTER_AUTH_URL}/dashboard`,
      });

      return { url: accountLink.url };
    } catch (error) {
      logger.error({ error }, "Failed to create Stripe onboarding link");
      throw new ActionError("Failed to create onboarding link");
    }
  },
);
