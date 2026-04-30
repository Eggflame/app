"use server";

import { z } from "zod";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { ActionError, adminActionClient } from "@/lib/safe-action";
import { stripe } from "@/lib/stripe";

const adminCreateOnboardingLinkSchema = z.object({
  creatorId: z.string(),
});

export const adminCreateOnboardingLinkAction = adminActionClient
  .inputSchema(adminCreateOnboardingLinkSchema)
  .action(async ({ parsedInput }) => {
    const { creatorId } = parsedInput;

    const creator = await db.creator.findUnique({
      where: { id: creatorId },
    });

    if (!creator) {
      throw new ActionError("Creator not found");
    }

    const stripeAccountId = creator.stripeAccountId;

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
      logger.error(
        { error, creatorId },
        "Failed to create Stripe onboarding link (admin)",
      );
      throw new ActionError("Failed to create onboarding link");
    }
  });
