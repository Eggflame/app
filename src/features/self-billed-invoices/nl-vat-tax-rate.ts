import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";
import {
  createInclusiveNlVatTaxRate,
  listActiveInclusiveTaxRates,
  NL_VAT_TAX_RATE_ROLE,
} from "./stripe";

type Creator = {
  id: string;
  stripeAccountId: string;
};

/**
 * Returns the id of the inclusive 21% Dutch VAT rate on the creator's connected
 * account, creating it on first use. Rates are matched by the `role` metadata
 * the app stamps on creation, so a rate the creator made in their own
 * dashboard is never picked up.
 */
export async function ensureNlVatTaxRate({
  creator,
}: {
  creator: Creator;
}): Promise<string> {
  const rates = await listActiveInclusiveTaxRates({
    stripeAccountId: creator.stripeAccountId,
  });
  const existing = rates.find(
    (rate) => rate.metadata?.role === NL_VAT_TAX_RATE_ROLE,
  );
  if (existing) return existing.id;

  const created = await createInclusiveNlVatTaxRate({
    stripeAccountId: creator.stripeAccountId,
    idempotencyKey: stripeIdempotencyKey("creator", creator.id, {
      step: "nl-vat-tax-rate",
    }),
  });
  return created.id;
}
