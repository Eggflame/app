import type { z } from "zod";
import { countryTaxIdMap } from "@/consts";
import type { addressSchema } from "@/features/brands/schemas";
import { stripe } from "@/lib/stripe";

type BillingAddress = z.infer<typeof addressSchema>;

export async function updateStripeBillingAddress(
  stripeCustomerId: string,
  billingAddress: BillingAddress,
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
  });
}

export async function createStripeTaxId(
  stripeCustomerId: string,
  taxId: string,
  country: string,
) {
  const taxIdTypes = countryTaxIdMap.get(country);
  if (!taxIdTypes?.[0]) return null;

  return stripe.customers.createTaxId(stripeCustomerId, {
    type: taxIdTypes[0],
    value: taxId,
  });
}

/**
 * Syncs billing address and tax ID to a Stripe customer in parallel.
 */
export async function syncBillingToStripe(
  stripeCustomerId: string,
  billingAddress: BillingAddress,
  taxId?: string | null,
) {
  await Promise.all([
    updateStripeBillingAddress(stripeCustomerId, billingAddress),
    taxId
      ? createStripeTaxId(stripeCustomerId, taxId, billingAddress.country)
      : null,
  ]);
}
