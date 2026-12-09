import {
  type Cents,
  ratioShareCents,
  subtractCents,
  sumCents,
} from "@/lib/money";

/**
 * Distributes `platformFeeAmount` across payouts proportionally to line-item amounts.
 * Last payout absorbs the rounding residual so `sum(shares) === campaignPlatformFeeAmount` exactly.
 */
export function distributePlatformFeeAcrossPayouts({
  payoutLineItemAmounts,
  campaignPlatformFeeAmount,
}: {
  payoutLineItemAmounts: Cents[];
  campaignPlatformFeeAmount: Cents;
}): Cents[] {
  if (campaignPlatformFeeAmount <= 0 || payoutLineItemAmounts.length === 0) {
    return payoutLineItemAmounts.map(() => sumCents());
  }
  const total = sumCents(...payoutLineItemAmounts);
  if (total <= 0) {
    return payoutLineItemAmounts.map(() => sumCents());
  }
  const shares = payoutLineItemAmounts.map((amount) =>
    ratioShareCents(campaignPlatformFeeAmount, amount, total),
  );
  const drift = subtractCents(campaignPlatformFeeAmount, sumCents(...shares));
  const last = shares.length - 1;
  if (drift !== 0 && last >= 0) {
    shares[last] = sumCents(shares[last], drift);
  }
  return shares;
}
