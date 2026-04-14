import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { getCreatorByStripeAccountId, updateCreatorStripeVerified } from "./db";
import { getStripeAccountStatus } from "./stripe";

export async function handleAccountUpdated(account: Stripe.Account) {
  const org = await getCreatorByStripeAccountId(account.id);

  if (!org) {
    logger.warn(
      { stripeAccountId: account.id },
      "Received account.updated for unknown organization",
    );
    return;
  }

  const status = await getStripeAccountStatus(account.id);
  const isVerified = status.isDetailsSubmitted && status.canReceivePayouts;

  await updateCreatorStripeVerified(org.id, isVerified);

  logger.info(
    {
      organizationId: org.id,
      stripeAccountId: account.id,
      stripeVerified: isVerified,
    },
    "Updated creator Stripe verification status",
  );
}
