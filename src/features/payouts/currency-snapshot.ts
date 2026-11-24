import { DEFAULT_CURRENCY } from "@/config/money";

// Payout currency is locked once the campaign is active; only a retried activation realigns it while the campaign is still a draft.
// FX conversion to EUR happens at Transfer time. Defaults to EUR for legacy/seed payouts.
export const PAYOUT_CURRENCY_DEFAULT = DEFAULT_CURRENCY;

export function snapshotPayoutCurrency(
  campaign: { currency?: string | null } | null | undefined,
): string {
  const ccy = campaign?.currency?.trim();
  if (!ccy) return PAYOUT_CURRENCY_DEFAULT;
  return ccy.toUpperCase();
}
