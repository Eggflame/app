import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import {
  getCreatorByStripeAccountId,
  updateCreatorStripeAccountFields,
} from "./db";
import { getStripeAccount } from "./stripe";
import { deriveCreatorStripeAccount } from "./stripe-account";

export function deriveTaxFieldsFromAccount(account: Stripe.V2.Core.Account) {
  const identity = account.identity;
  const taxCountry = identity?.country?.toUpperCase() ?? null;
  const businessIdNumberTypes =
    identity?.business_details?.id_numbers?.map((idNumber) => idNumber.type) ??
    [];
  const individualIdNumberTypes =
    identity?.individual?.id_numbers?.map((idNumber) => idNumber.type) ?? [];
  const taxIdTypes = [...businessIdNumberTypes, ...individualIdNumberTypes];

  return { taxIdTypes, taxCountry };
}

export async function handleAccountUpdated(stripeAccountId: string) {
  const creator = await getCreatorByStripeAccountId(stripeAccountId);

  if (!creator) {
    logger.warn(
      { stripeAccountId },
      "Received Stripe account event for unknown creator",
    );
    return;
  }

  const fullAccount = await getStripeAccount(stripeAccountId);
  const stripeAccount = deriveCreatorStripeAccount(fullAccount);
  const { isVerified } = stripeAccount;
  const stripeCurrency = fullAccount.defaults?.currency?.toUpperCase();
  const { taxIdTypes, taxCountry } = deriveTaxFieldsFromAccount(fullAccount);

  const fields = {
    stripeVerified: isVerified,
    ...(stripeCurrency ? { currency: stripeCurrency } : {}),
    taxIdTypes,
    taxCountry,
  };
  const unchanged =
    fields.stripeVerified === creator.stripeVerified &&
    (fields.currency ?? creator.currency) === creator.currency &&
    fields.taxCountry === creator.taxCountry &&
    fields.taxIdTypes.length === creator.taxIdTypes.length &&
    fields.taxIdTypes.every(
      (type, index) => type === creator.taxIdTypes[index],
    );

  if (unchanged) return stripeAccount;

  await updateCreatorStripeAccountFields(creator.id, fields);

  logger.info(
    {
      creatorId: creator.id,
      organizationId: creator.organizationId,
      stripeAccountId,
      ...fields,
    },
    "Updated creator from Stripe account event",
  );

  return stripeAccount;
}
