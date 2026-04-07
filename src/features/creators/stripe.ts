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
  return stripe.v2.core.accounts.create({
    contact_email: email,
    display_name: organizationName,
    dashboard: "express",
    defaults: {
      responsibilities: {
        fees_collector: "stripe",
        losses_collector: "stripe",
      },
    },
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { requested: true },
          },
        },
      },
    },
    metadata: {
      organizationId: organizationId,
    },
  });
};

export const getStripeAccount = async (stripeAccountId: string) => {
  return stripe.v2.core.accounts.retrieve(stripeAccountId);
};

export async function getStripeAccountStatus(stripeAccountId: string) {
  try {
    const account = await getStripeAccount(stripeAccountId);

    const currentlyDue =
      account.requirements?.entries
        ?.filter((e) => e.awaiting_action_from === "user")
        .map((e) => e.description) || [];

    const hasNoUserRequirements = currentlyDue.length === 0;
    const isRecipientActive =
      account.applied_configurations?.includes("recipient") ?? false;

    return {
      // Has the user completed the onboarding form?
      isDetailsSubmitted: hasNoUserRequirements && isRecipientActive,
      // Can they receive payouts via transfers?
      canReceivePayouts: isRecipientActive,
      // Are there specific requirements still missing?
      currentlyDue,
    };
  } catch (error) {
    logger.error({ error, stripeAccountId }, "Failed to fetch Stripe account");
    throw new Error("Failed to fetch account status");
  }
}

export const getStripeAccountPayouts = async (stripeAccountId: string) => {
  return stripe.payouts.list({}, { stripeAccount: stripeAccountId });
};
