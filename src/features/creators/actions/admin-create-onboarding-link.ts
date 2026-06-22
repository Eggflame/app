"use server";

import { z } from "zod";
import { requireAppUrl } from "@/config/app";
import { getCreatorById } from "@/features/creators/db";
import { signOnboardingToken } from "@/lib/onboarding-token";
import { ActionError, adminActionClient } from "@/lib/safe-action";

const adminCreateOnboardingLinkSchema = z.object({
  creatorId: z.string(),
});

/**
 * Returns a stable, ~30-day Eggflame-hosted onboarding URL the admin can send
 * to a creator. The short-lived Stripe Account Link is minted just-in-time when
 * the creator clicks through on that page (see /stripe/onboarding/[token]), so
 * the link is never expired by the time the creator reaches Stripe.
 */
export const adminCreateOnboardingLinkAction = adminActionClient
  .inputSchema(adminCreateOnboardingLinkSchema)
  .action(async ({ parsedInput }) => {
    const { creatorId } = parsedInput;

    const creator = await getCreatorById(creatorId);

    if (!creator) {
      throw new ActionError("Creator not found");
    }

    if (!creator.stripeAccountId) {
      throw new ActionError("No Stripe account found");
    }

    const baseUrl = requireAppUrl();
    const token = signOnboardingToken(creatorId);

    return { url: `${baseUrl}/stripe/onboarding/${token}` };
  });
