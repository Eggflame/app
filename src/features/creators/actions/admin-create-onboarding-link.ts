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
      const baseUrl = process.env.NEXT_PUBLIC_APP_URL;
      if (!baseUrl) {
        throw new Error("NEXT_PUBLIC_APP_URL is not configured");
      }
      const accountLink = await stripe.v2.core.accountLinks.create({
        account: stripeAccountId,
        use_case: {
          type: "account_onboarding",
          account_onboarding: {
            configurations: ["merchant", "recipient"],
            return_url: `${baseUrl}/stripe/return`,
            refresh_url: `${baseUrl}/stripe/refresh`,
          },
        },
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
