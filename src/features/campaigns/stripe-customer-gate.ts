export const BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE =
  "This brand has no Stripe customer yet. Add one in the brand's billing settings before creating a campaign.";

export function brandHasStripeCustomer<
  Brand extends { stripeCustomerId: string | null },
>(brand: Brand): brand is Brand & { stripeCustomerId: string } {
  return Boolean(brand.stripeCustomerId);
}
