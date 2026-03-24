import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

export const createStripeAccount = async ({
  email,
  organizationId,
  organizationName,
}: {
  email: string;
  organizationId: string;
  organizationName: string;
}) => {
  return stripe.accounts.create({
    type: "express",
    email,
    business_profile: {
      name: organizationName,
    },
    metadata: {
      organizationId: organizationId,
    },
    settings: {
      payouts: {
        schedule: {
          interval: "manual",
        },
      },
    },
  });
};

export async function getStripeAccountStatus(stripeAccountId: string) {
  try {
    const account = await stripe.accounts.retrieve(stripeAccountId);

    return {
      // Has the user completed the onboarding form?
      isDetailsSubmitted: account.details_submitted,
      // Can they accept payments?
      canAcceptPayments: account.charges_enabled,
      // Can they withdraw money to their bank?
      canReceivePayouts: account.payouts_enabled,
      // Are there specific requirements still missing?
      currentlyDue: account.requirements?.currently_due || [],
      eventuallyDue: account.requirements?.eventually_due || [],
      disabledReason: account.requirements?.disabled_reason,
    };
  } catch (error) {
    logger.error({ error, stripeAccountId }, "Failed to fetch Stripe account");
    throw new Error("Failed to fetch account status");
  }
}
