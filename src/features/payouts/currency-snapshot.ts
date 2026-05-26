import { DEFAULT_CURRENCY } from "@/config/money";

// Payout currency is locked at creation; never mutated by later Campaign edits.
// FX conversion to EUR happens at Transfer time. Defaults to EUR for legacy/seed payouts.
export const PAYOUT_CURRENCY_DEFAULT = DEFAULT_CURRENCY;

export function snapshotPayoutCurrency(
  campaign: { currency?: string | null } | null | undefined,
): string {
  const ccy = campaign?.currency?.trim();
  if (!ccy) return PAYOUT_CURRENCY_DEFAULT;
  return ccy.toUpperCase();
}
