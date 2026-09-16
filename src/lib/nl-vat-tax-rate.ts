import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";

export async function ensureNlVatTaxRate({
  inclusive,
  stripeAccountId,
  idempotencyKey,
}: {
  inclusive: boolean;
  stripeAccountId?: string;
  idempotencyKey: string;
}): Promise<string> {
  const role = inclusive ? "nl_vat" : "nl_vat_exclusive";
  const account = stripeAccountId ? { stripeAccount: stripeAccountId } : {};

  const rates = await stripe.taxRates.list(
    { active: true, inclusive, limit: 100 },
    account,
  );
  const existing = rates.data.find((rate) => rate.metadata?.role === role);
  if (existing) return existing.id;

  const params: Stripe.TaxRateCreateParams = {
    display_name: "BTW",
    percentage: 21,
    inclusive,
    country: "NL",
    tax_type: "vat",
    metadata: { role },
  };
  const created = await stripe.taxRates.create(params, {
    ...account,
    idempotencyKey,
  });
  return created.id;
}
