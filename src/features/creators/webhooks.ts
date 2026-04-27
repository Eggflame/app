import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { getCreatorByStripeAccountId } from "./db";
import { getStripeAccount, getStripeAccountStatus } from "./stripe";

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

  const fullAccount = await getStripeAccount(account.id);
  const stripeCurrency = fullAccount.defaults?.currency?.toUpperCase();

  await db.creator.update({
    where: { id: creator.id },
    data: {
      stripeVerified: isVerified,
      ...(stripeCurrency ? { currency: stripeCurrency } : {}),
    },
  });

  logger.info(
    {
      creatorId: creator.id,
      organizationId: creator.organizationId,
      stripeAccountId: account.id,
      stripeVerified: isVerified,
      currency: stripeCurrency,
    },
    "Updated creator from Stripe account.updated",
  );
}
