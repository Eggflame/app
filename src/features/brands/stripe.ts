import Stripe from "stripe";
import type { z } from "zod";
import { countryTaxIdMap } from "@/consts";
import type { addressSchema } from "@/features/brands/schema";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

type BillingAddress = z.infer<typeof addressSchema>;

export async function updateStripeBillingDetails(
  stripeCustomerId: string,
  billingAddress: BillingAddress,
  email?: string | null,
) {
  return stripe.customers.update(stripeCustomerId, {
    address: {
      line1: billingAddress.line1,
      line2: billingAddress.line2 || undefined,
      city: billingAddress.city,
      state: billingAddress.state || undefined,
      postal_code: billingAddress.postalCode,
      country: billingAddress.country,
    },
    ...(email ? { email } : {}),
  });
}

export async function createStripeTaxId(
  stripeCustomerId: string,
  taxId: string,
  country: string,
) {
  const taxIdTypes = countryTaxIdMap.get(country);
  if (!taxIdTypes?.[0]) {
    if (taxId) {
      logger.warn(`Tax ID provided for unsupported country: ${country}`);
    }
    return null;
  }

  try {
    return await stripe.taxIds.create({
      type: taxIdTypes[0],
      value: taxId,
      owner: { type: "customer", customer: stripeCustomerId },
    });
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeError &&
      (error.code === "tax_id_already_exists" ||
        error.message?.includes("already exists"))
    ) {
      logger.info(
        `Tax ID already exists for customer ${stripeCustomerId}, skipping`,
      );
      return null;
    }
    throw error;
  }
}

/**
 * Syncs billing address and tax ID to a Stripe customer in parallel.
 */
export async function syncBillingToStripe(
  stripeCustomerId: string,
  billingAddress: BillingAddress,
  taxId?: string | null,
  email?: string | null,
) {
  await Promise.all([
    updateStripeBillingDetails(stripeCustomerId, billingAddress, email),
    taxId
      ? createStripeTaxId(stripeCustomerId, taxId, billingAddress.country)
      : null,
  ]);
}
