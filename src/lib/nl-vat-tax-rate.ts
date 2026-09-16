import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";

export const NL_VAT_TAX_RATE_ROLE = "nl_vat";
export const NL_VAT_TAX_RATE_EXCLUSIVE_ROLE = "nl_vat_exclusive";

function roleFor(inclusive: boolean): string {
  return inclusive ? NL_VAT_TAX_RATE_ROLE : NL_VAT_TAX_RATE_EXCLUSIVE_ROLE;
}

async function listActiveNlVatTaxRates({
  inclusive,
  stripeAccountId,
}: {
  inclusive: boolean;
  stripeAccountId?: string;
}): Promise<Stripe.TaxRate[]> {
  const params = { active: true, inclusive, limit: 100 };
  const page = stripeAccountId
    ? await stripe.taxRates.list(params, { stripeAccount: stripeAccountId })
    : await stripe.taxRates.list(params);
  return page.data;
}

async function createNlVatTaxRate({
  inclusive,
  stripeAccountId,
  idempotencyKey,
}: {
  inclusive: boolean;
  stripeAccountId?: string;
  idempotencyKey: string;
}): Promise<Stripe.TaxRate> {
  const params: Stripe.TaxRateCreateParams = {
    display_name: "BTW",
    percentage: 21,
    inclusive,
    country: "NL",
    tax_type: "vat",
    metadata: { role: roleFor(inclusive) },
  };
  return stripeAccountId
    ? await stripe.taxRates.create(params, {
        stripeAccount: stripeAccountId,
        idempotencyKey,
      })
    : await stripe.taxRates.create(params, { idempotencyKey });
}

export async function ensureNlVatTaxRate({
  inclusive,
  stripeAccountId,
  idempotencyKey,
}: {
  inclusive: boolean;
  stripeAccountId?: string;
  idempotencyKey: string;
}): Promise<string> {
  const rates = await listActiveNlVatTaxRates({ inclusive, stripeAccountId });
  const existing = rates.find(
    (rate) => rate.metadata?.role === roleFor(inclusive),
  );
  if (existing) return existing.id;

  const created = await createNlVatTaxRate({
    inclusive,
    stripeAccountId,
    idempotencyKey,
  });
  return created.id;
}
