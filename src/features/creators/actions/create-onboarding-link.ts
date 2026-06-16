"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { requireAppUrl } from "@/config/app";
import { getCreatorForOnboarding } from "@/features/creators/db";
import { createStripeAccountOnboardingLink } from "@/features/creators/stripe";
import { logger } from "@/lib/logger";
import { verifyOnboardingToken } from "@/lib/onboarding-token";
import { rateLimit } from "@/lib/rate-limit";
import { ActionError, actionClient } from "@/lib/safe-action";

const createOnboardingLinkSchema = z.object({
  token: z.string(),
});

/**
 * Public, unauthenticated mint endpoint behind the stable onboarding page.
 * Called when the creator clicks "Set up your payment account": it verifies
 * the stable token, resolves the creator, mints a *fresh* Stripe Account Link
 * (so it is seconds old when the creator reaches Stripe), and returns its URL
 * for a client-side redirect.
 *
 * The Stripe link's refresh_url points back at this same tokenized page so an
 * expired-link bounce simply re-mints — no dead end. The return_url is the
 * static "we're verifying your details" page.
 *
 * Rate-limited per token + IP as cheap insurance on a public Stripe-touching
 * endpoint (see src/lib/rate-limit.ts).
 */
export const createOnboardingLinkAction = actionClient
  .inputSchema(createOnboardingLinkSchema)
  .action(async ({ parsedInput }) => {
    const { token } = parsedInput;

    const ip =
      (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";
    const { allowed } = rateLimit(`onboarding-mint:${token}:${ip}`, {
      limit: 5,
      windowMs: 60_000,
    });
    if (!allowed) {
      throw new ActionError("Too many requests. Please try again in a moment.");
    }

    const verified = verifyOnboardingToken(token);
    if (!verified.ok) {
      throw new ActionError("This onboarding link is no longer valid.");
    }

    const creator = await getCreatorForOnboarding(verified.creatorId);
    if (!creator?.stripeAccountId) {
      throw new ActionError("This onboarding link is no longer valid.");
    }

    try {
      const baseUrl = requireAppUrl();
      const accountLink = await createStripeAccountOnboardingLink({
        stripeAccountId: creator.stripeAccountId,
        returnUrl: `${baseUrl}/stripe/return`,
        refreshUrl: `${baseUrl}/stripe/onboarding/${token}`,
      });

      return { url: accountLink.url };
    } catch (error) {
      logger.error(
        { error, creatorId: verified.creatorId },
        "Failed to mint Stripe onboarding link (public)",
      );
      throw new ActionError("Failed to start onboarding. Please try again.");
    }
  });
