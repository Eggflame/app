import type { Payout } from "@/generated/prisma/client";
import { asCents, type Cents } from "@/lib/money";

type TransferFacts = {
  stripeTransferAmount: Cents | null;
  transferAmountReversed: Cents | null;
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

export function storedTransferFacts(
  payout: Pick<
    Payout,
    "stripeTransferId" | "stripeTransferAmount" | "transferAmountReversed"
  >,
): TransferFacts & { stripeTransferId: string | null } {
  return {
    stripeTransferId: payout.stripeTransferId,
    stripeTransferAmount: asCents(payout.stripeTransferAmount),
    transferAmountReversed: asCents(payout.transferAmountReversed),
  };
}

export function countReleasedPayouts(
  payouts: {
    stripeTransferId: string | null;
    transfer: { amount: Cents; amountReversed: Cents | null } | null;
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

/**
 * A failed self-billed invoice can be retried only while the transfer stands:
 * after a full reversal the creator kept nothing to invoice for.
 */
export function isSelfBillingRetryable(
  payout: TransferFacts & {
    stripeTransferId: string | null;
    selfBillingStatus: string;
  },
): boolean {
  return payout.selfBillingStatus === "failed" && isPayoutReleased(payout);
}
