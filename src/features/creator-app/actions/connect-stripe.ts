"use server";

import { requireAppUrl } from "@/config/app";
import { updateCreatorStripeAccountFields } from "@/features/creators/db";
import {
  createStripeAccount,
  createStripeAccountOnboardingLink,
} from "@/features/creators/stripe";
import { logger } from "@/lib/logger";
import { ActionError, creatorContextClient } from "@/lib/safe-action";

const CONNECT_FAILED = "Could not reach Stripe. Please try again.";

export const connectStripeAction = creatorContextClient.action(
  async ({ ctx: { creator, organization, user } }) => {
    let stripeAccountId = creator.stripeAccountId;

    if (!stripeAccountId) {
      if (!creator.taxCountry) {
        throw new ActionError(
          "Your country is missing. Add it in Settings first.",
        );
      }

      try {
        const account = await createStripeAccount({
          creatorId: creator.id,
          country: creator.taxCountry,
          email: user.email,
          organizationId: organization.id,
          organizationName: organization.name,
        });
        stripeAccountId = account.id;
      } catch (error) {
        logger.error(
          { error, creatorId: creator.id },
          "Failed to create Stripe account",
        );
        throw new ActionError(CONNECT_FAILED);
      }

      await updateCreatorStripeAccountFields(creator.id, { stripeAccountId });
    }

    try {
      const creatorUrl = `${requireAppUrl()}/creator`;
      const link = await createStripeAccountOnboardingLink({
        stripeAccountId,
        returnUrl: creatorUrl,
        refreshUrl: creatorUrl,
      });
      return { url: link.url };
    } catch (error) {
      logger.error(
        { error, creatorId: creator.id },
        "Failed to mint Stripe onboarding link",
      );
      throw new ActionError(CONNECT_FAILED);
    }
  },
);
