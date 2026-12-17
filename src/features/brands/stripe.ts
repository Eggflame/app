import { createHash } from "node:crypto";
import Stripe from "stripe";
import type { z } from "zod";
import { resolveTaxIdType } from "@/config/tax-id-types";
import type { addressSchema } from "@/features/brands/schema";
import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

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
  // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: sets absolute values, so a repeat converges, see #1065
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
  slug: string;
  email: string;
  name: string;
  billingAddress: BillingAddress;
  /** Recorded in metadata only; Stripe's Customer.currency locks on first finalized invoice. */
  currency: string;
  taxId?: string | null;
  taxIdType?: string | null;
}): Promise<Stripe.Customer> {
  const { slug, email, name, billingAddress, currency, taxId, taxIdType } =
    params;
  const type = resolveTaxIdType(billingAddress.country, taxIdType);
  const customer: Stripe.CustomerCreateParams = {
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
    ...(taxId && type ? { tax_id_data: [{ type, value: taxId }] } : {}),
  };
  const details = createHash("sha256")
    .update(JSON.stringify(customer))
    .digest("hex")
    .slice(0, 12);
  return await stripe.customers.create(customer, {
    idempotencyKey: stripeIdempotencyKey("brand", slug, {
      step: `customer-${details}`,
    }),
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
  const resolvedType = resolveTaxIdType(country, taxIdType);
  if (!resolvedType) {
    if (taxId) {
      logger.warn(`Tax ID provided for unsupported country: ${country}`);
    }
    return null;
  }

  try {
    // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: the billing sync creates only a tax id the customer lacks, and the catch below treats a duplicate refusal as done, see #1065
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

/** Sync billing address and tax id to Stripe. A new tax id is created before the old ones are deleted, so a refused edit keeps the old id. */
export async function syncBillingToStripe(
  stripeCustomerId: string,
  billingAddress: BillingAddress,
  taxId?: string | null,
  email?: string | null,
  taxIdType?: string | null,
) {
  await updateStripeBillingDetails(stripeCustomerId, billingAddress, email);

  const { data: held } = await stripe.customers.listTaxIds(stripeCustomerId, {
    limit: 100,
  });
  const type = resolveTaxIdType(billingAddress.country, taxIdType);
  const kept = taxId
    ? held.find((t) => t.value === taxId && t.type === type)
    : undefined;
  if (taxId && !kept) {
    await createStripeTaxId(
      stripeCustomerId,
      taxId,
      billingAddress.country,
      taxIdType,
    );
  }

  await Promise.all(
    held
      .filter((t) => t !== kept)
      .map((t) =>
        stripe.customers.deleteTaxId(stripeCustomerId, t.id).catch((error) => {
          logger.warn(
            { error, stripeCustomerId, taxIdId: t.id },
            "Failed to delete existing Stripe tax id; continuing",
          );
        }),
      ),
  );
}
