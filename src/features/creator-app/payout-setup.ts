import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import { handleAccountUpdated } from "@/features/creators/webhooks";
import { logger } from "@/lib/logger";

export type PayoutSetupState =
  | "not-connected"
  | "pending"
  | "action-needed"
  | "verified";

export function derivePayoutSetupState(
  account: CreatorStripeAccount | undefined,
): PayoutSetupState {
  if (!account) return "not-connected";
  if (account.isVerified) return "verified";
  const needsCreator =
    !account.isDetailsSubmitted || account.currentlyDue.length > 0;
  return needsCreator ? "action-needed" : "pending";
}

export async function loadPayoutSetupState(creator: {
  id: string;
  stripeAccountId: string | null;
  stripeVerified: boolean;
}): Promise<PayoutSetupState> {
  if (creator.stripeVerified) return "verified";
  if (!creator.stripeAccountId) return "not-connected";

  try {
    return derivePayoutSetupState(
      await handleAccountUpdated(creator.stripeAccountId),
    );
  } catch (error) {
    logger.error(
      { error, creatorId: creator.id },
      "Failed to reconcile Stripe account on creator home",
    );
    return "pending";
  }
}
