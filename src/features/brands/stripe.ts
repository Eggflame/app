import Stripe from "stripe";
import type { z } from "zod";
import { countryTaxIdMap } from "@/config/tax-id-types";
import type { addressSchema } from "@/features/brands/schema";
import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

type BillingAddress = z.infer<typeof addressSchema>;

function taxExemptFor(billingAddress: BillingAddress): "reverse" | "none" {
  return deriveBrandVatTreatment({ billingAddress }) === "reverse_charge"
    ? "reverse"
    : "none";
}

export async function updateStripeBillingDetails(
  stripeCustomerId: string,
  billingAddress: BillingAddress,
  email?: string | null,
) {
  return stripe.customers.update(stripeCustomerId, {
    address: {
      line1: billingAddress.line1,
      line2: billingAddress.line2?.trim() ?? "",
      city: billingAddress.city,
      state: billingAddress.state?.trim() ?? "",
      postal_code: billingAddress.postalCode,
      country: billingAddress.country,
    },
    tax_exempt: taxExemptFor(billingAddress),
    ...(email ? { email } : {}),
  });
}

export async function createStripeCustomer(params: {
  email: string;
  name: string;
  billingAddress: BillingAddress;
  /** Recorded in metadata only; Stripe's Customer.currency locks on first finalized invoice. */
  currency: string;
}): Promise<Stripe.Customer> {
  const { email, name, billingAddress, currency } = params;
  return await stripe.customers.create({
    email,
    name,
    address: {
      line1: billingAddress.line1,
      line2: billingAddress.line2?.trim() || undefined,
      city: billingAddress.city,
      state: billingAddress.state?.trim() || undefined,
      postal_code: billingAddress.postalCode,
      country: billingAddress.country,
    },
    tax_exempt: taxExemptFor(billingAddress),
    metadata: { currency },
  });
}

/** First tax id on a customer, or null. `customer.updated`/`tax_id.*` payloads don't carry tax ids, so we re-fetch. */
export async function getFirstStripeTaxId(
  stripeCustomerId: string,
): Promise<{ value: string; type: string } | null> {
  const list = await stripe.customers.listTaxIds(stripeCustomerId, {
    limit: 1,
  });
  const first = list.data[0];
  if (!first) return null;
  return { value: first.value, type: first.type };
}

export async function createStripeTaxId(
  stripeCustomerId: string,
  taxId: string,
  country: string,
  taxIdType?: string | null,
) {
  const countryTypes = countryTaxIdMap.get(country);
  const resolvedType = (taxIdType || countryTypes?.[0]) as
    | Stripe.CustomerCreateTaxIdParams.Type
    | undefined;
  if (!resolvedType) {
    if (taxId) {
      logger.warn(`Tax ID provided for unsupported country: ${country}`);
    }
    return null;
  }

  try {
    return await stripe.taxIds.create({
      type: resolvedType,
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

// Stripe tax ids are immutable, so changing type/value requires delete + recreate.
async function deleteAllStripeTaxIds(stripeCustomerId: string) {
  const list = await stripe.customers.listTaxIds(stripeCustomerId, {
    limit: 100,
  });
  await Promise.all(
    list.data.map((t) =>
      stripe.customers.deleteTaxId(stripeCustomerId, t.id).catch((error) => {
        logger.warn(
          { error, stripeCustomerId, taxIdId: t.id },
          "Failed to delete existing Stripe tax id; continuing",
        );
      }),
    ),
  );
}

/** Sync billing address and tax id to Stripe; tax id is delete+recreate when `taxIdChanged`. */
export async function syncBillingToStripe(
  stripeCustomerId: string,
  billingAddress: BillingAddress,
  taxId?: string | null,
  email?: string | null,
  taxIdType?: string | null,
  taxIdChanged = true,
) {
  await updateStripeBillingDetails(stripeCustomerId, billingAddress, email);

  if (!taxIdChanged) return;

  await deleteAllStripeTaxIds(stripeCustomerId);
  if (taxId) {
    await createStripeTaxId(
      stripeCustomerId,
      taxId,
      billingAddress.country,
      taxIdType,
    );
  }
}
