"use server";

import { headers } from "next/headers";
import {
  createStripeAccount,
  getStripeAccountStatus,
} from "@/features/creators/stripe";
import { auth } from "@/lib/auth";
import { ActionError, creatorActionClient } from "@/lib/safe-action";
import { stripe } from "@/lib/stripe";

export const startPayoutSetupAction = creatorActionClient.action(
  async ({ ctx }) => {
    let stripeAccountId = ctx.organization.stripeAccountId;
    if (!stripeAccountId) {
      const account = await createStripeAccount({
        email: ctx.user.email,
        organizationId: ctx.organization.id,
        organizationName: ctx.organization.name,
      });

      stripeAccountId = account.id;

      await auth.api.updateOrganization({
        body: {
          organizationId: ctx.organization.id,
          data: {
            stripeAccountId,
          },
        },
        headers: await headers(),
      });
    }

    if (!stripeAccountId) {
      throw new ActionError("Failed to create Stripe account.");
    }

    const stripeAccountStatus = await getStripeAccountStatus(stripeAccountId);

    if (stripeAccountStatus.isDetailsSubmitted) {
      throw new ActionError("Stripe account details already submitted.");
    }

    const accountLink = await stripe.v2.core.accountLinks.create({
      account: stripeAccountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          configurations: ["recipient"],
          refresh_url: `${process.env.BETTER_AUTH_URL}/onboarding`,
          return_url: `${process.env.BETTER_AUTH_URL}/onboarding`,
        },
      },
    });

    return accountLink.url;
  },
);
