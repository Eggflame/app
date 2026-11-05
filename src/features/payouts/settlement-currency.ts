/**
 * Currencies the platform Stripe balance holds. When the brand invoice is in
 * one of these, the funds settle on the platform balance without FX conversion,
 * so the Transfer can be created in the same currency, with no platform-side hop.
 */
const STRIPE_HELD_SETTLEMENT_CURRENCIES = new Set(["EUR", "USD"]);

/**
 * Where Stripe settles a brand invoice in a currency the platform balance does
 * not hold. The release path reads the real currency back from the
 * BalanceTransaction; this is the same assumption for display-only estimates.
 */
export const UNHELD_SETTLEMENT_CURRENCY = "EUR";

/**
 * Whether the platform Stripe balance holds this currency directly. Used to
 * decide when a live balance read is meaningful for the balance-short check.
 */
export function isStripeHeldSettlementCurrency(currency: string): boolean {
  return STRIPE_HELD_SETTLEMENT_CURRENCIES.has(currency.toUpperCase());
}

export function settlementCurrencyFor(currency: string): string {
  return isStripeHeldSettlementCurrency(currency)
    ? currency.toUpperCase()
    : UNHELD_SETTLEMENT_CURRENCY;
}
