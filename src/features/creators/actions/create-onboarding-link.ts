"use server";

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
 * Rate-limited per creator as cheap insurance on a public Stripe-touching
 * endpoint (see src/lib/rate-limit.ts). We verify the token first so only
 * signature-valid requests ever reach the limiter or the database — garbage
 * input is rejected for free and never allocates limiter state. Keyed on the
 * resolved creatorId rather than the client IP: on Cloud Run the forwarded IP
 * is both untrustworthy and client-spoofable, so an IP key would buy nothing.
 */
export const createOnboardingLinkAction = actionClient
  .inputSchema(createOnboardingLinkSchema)
  .action(async ({ parsedInput }) => {
    const { token } = parsedInput;

    const verified = verifyOnboardingToken(token);
    if (!verified.ok) {
      throw new ActionError("This onboarding link is no longer valid.");
    }

    const { allowed } = rateLimit(`onboarding-mint:${verified.creatorId}`, {
      limit: 5,
      windowMs: 60_000,
    });
    if (!allowed) {
      throw new ActionError("Too many requests. Please try again in a moment.");
    }

    const creator = await getCreatorForOnboarding(verified.creatorId);
    if (!creator?.stripeAccountId) {
      throw new ActionError("This onboarding link is no longer valid.");
    }

    try {
      const baseUrl = requireAppUrl();
      const accountLink = await createStripeAccountOnboardingLink({
        stripeAccountId: creator.stripeAccountId,
        returnUrl: `${baseUrl}/stripe/onboarding/${token}`,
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
