"use server";

import { logger } from "@/lib/logger";
import { ActionError, creatorActionClient } from "@/lib/safe-action";
import { stripe } from "@/lib/stripe";

export const createDashboardLinkAction = creatorActionClient.action(
  async ({ ctx }) => {
    const stripeAccountId = ctx.organization.stripeAccountId;

    if (!stripeAccountId) {
      throw new ActionError("No Stripe account found");
    }

    try {
      const loginLink = await stripe.accounts.createLoginLink(stripeAccountId);
      return { url: loginLink.url };
    } catch (error) {
      logger.error({ error }, "Failed to create Stripe dashboard link");
      throw new ActionError("Failed to create dashboard link");
    }
  },
);
