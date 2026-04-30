/**
 * Pure helper for snapshotting `Campaign.currency` onto a new `Payout`.
 *
 * Per issue #97 acceptance criteria, the payout's currency is locked at
 * creation time and never mutated afterwards — it carries the brand-currency
 * amount independently of any future Campaign edits, and the FX conversion
 * to EUR happens at Transfer time.
 *
 * The default fallback is "EUR" so legacy payouts and seeds without an
 * explicit currency continue to behave correctly.
 */

export const PAYOUT_CURRENCY_DEFAULT = "EUR" as const;

export function snapshotPayoutCurrency(
  campaign: { currency?: string | null } | null | undefined,
): string {
  const ccy = campaign?.currency?.trim();
  if (!ccy) return PAYOUT_CURRENCY_DEFAULT;
  return ccy.toUpperCase();
}
