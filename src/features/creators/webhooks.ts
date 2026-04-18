import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { getCreatorByStripeAccountId, updateCreatorStripeVerified } from "./db";
import { getStripeAccountStatus } from "./stripe";

export async function handleAccountUpdated(account: Stripe.Account) {
  const creator = await getCreatorByStripeAccountId(account.id);

  if (!creator) {
    logger.warn(
      { stripeAccountId: account.id },
      "Received account.updated for unknown creator",
    );
    return;
  }

  const status = await getStripeAccountStatus(account.id);
  const isVerified = status.isDetailsSubmitted && status.canReceivePayouts;

  await updateCreatorStripeVerified(creator.id, isVerified);

  logger.info(
    {
      creatorId: creator.id,
      organizationId: creator.organizationId,
      stripeAccountId: account.id,
      stripeVerified: isVerified,
    },
    "Updated creator Stripe verification status",
  );
}
