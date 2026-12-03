type TransferFacts = {
  stripeTransferAmount: number | null;
  transferAmountReversed: number | null;
};

export function isTransferFullyReversed({
  stripeTransferAmount,
  transferAmountReversed,
}: TransferFacts): boolean {
  return (
    stripeTransferAmount != null &&
    stripeTransferAmount > 0 &&
    transferAmountReversed != null &&
    transferAmountReversed >= stripeTransferAmount
  );
}

/**
 * A payout counts as released while its transfer is live. A fully reversed
 * transfer keeps its id, but the money is back on the platform, so lifecycle
 * guards (void, void-revert, cancel) no longer treat it as paid out.
 */
export function isPayoutReleased(
  payout: TransferFacts & { stripeTransferId: string | null },
): boolean {
  return Boolean(payout.stripeTransferId) && !isTransferFullyReversed(payout);
}

export function countReleasedPayouts(
  payouts: {
    stripeTransferId: string | null;
    transfer: { amount: number; amountReversed: number | null } | null;
  }[],
): number {
  return payouts.filter((payout) =>
    isPayoutReleased({
      stripeTransferId: payout.stripeTransferId,
      stripeTransferAmount: payout.transfer?.amount ?? null,
      transferAmountReversed: payout.transfer?.amountReversed ?? null,
    }),
  ).length;
}
