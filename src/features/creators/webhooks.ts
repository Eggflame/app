import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { getCreatorByStripeAccountId } from "./db";
import { getStripeAccount, getStripeAccountStatus } from "./stripe";
import { deriveStripeVerified } from "./stripe-verified";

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
  const isVerified = deriveStripeVerified(status);

  const fullAccount = await getStripeAccount(account.id);
  const stripeCurrency = fullAccount.defaults?.currency?.toUpperCase();

  // Denormalize tax info from the Stripe Account when present.
  // Stripe never returns the raw tax_id value through the API (only
  // existence/type), so we read taxIdType and taxCountry only. Individuals
  // without a tax ID leave these fields null.
  const identity = fullAccount.identity;
  const taxCountry = identity?.country?.toUpperCase() ?? null;
  const businessIdNumberType =
    identity?.business_details?.id_numbers?.[0]?.type ?? null;
  const individualIdNumberType =
    identity?.individual?.id_numbers?.[0]?.type ?? null;
  const taxIdType = businessIdNumberType ?? individualIdNumberType ?? null;

  await db.creator.update({
    where: { id: creator.id },
    data: {
      stripeVerified: isVerified,
      ...(stripeCurrency ? { currency: stripeCurrency } : {}),
      taxIdType,
      taxCountry,
    },
  });

  logger.info(
    {
      creatorId: creator.id,
      organizationId: creator.organizationId,
      stripeAccountId: account.id,
      stripeVerified: isVerified,
      currency: stripeCurrency,
      taxIdType,
      taxCountry,
    },
    "Updated creator from Stripe account.updated",
  );
}
