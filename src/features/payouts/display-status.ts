import { isTransferFullyReversed } from "@/features/payouts/transfer-state";
import type { Cents } from "@/lib/money";

export type PayoutDisplayStatus =
  | "released"
  | "reversed"
  | "partly_reversed"
  | "awaiting_payment"
  | "awaiting_sign_off"
  | "blocked"
  | "cancelled"
  | "archived"
  | "pending";

/**
 * "pending" keeps its stored meaning for filters and links: invoice paid, no
 * transfer yet. The display splits it by who has to act next, in the order
 * of the facts an admin can change. A transfer that Stripe reversed shows as
 * reversed, whatever the invoice says. An unreleased payout of a locked
 * campaign reads as the lock, because the admin cannot act on it.
 */
export function payoutDisplayStatus(facts: {
  stripeTransferId: string | null;
  invoiceStatus: string | null | undefined;
  deliverableStatus: string | null | undefined;
  invoiceAdjusted: boolean;
  transferAmount: Cents | null;
  transferAmountReversed: Cents | null;
  campaign: { status: string; archivedAt?: Date | null };
}): PayoutDisplayStatus {
  if (facts.stripeTransferId) {
    if (
      isTransferFullyReversed({
        stripeTransferAmount: facts.transferAmount,
        transferAmountReversed: facts.transferAmountReversed,
      })
    ) {
      return "reversed";
    }
    if ((facts.transferAmountReversed ?? 0) > 0) return "partly_reversed";
    return "released";
  }
  if (facts.campaign.status === "cancelled") return "cancelled";
  if (facts.campaign.archivedAt != null) return "archived";
  if (facts.invoiceStatus !== "paid") return "awaiting_payment";
  if (facts.deliverableStatus !== "approved") return "awaiting_sign_off";
  if (facts.invoiceAdjusted) return "blocked";
  return "pending";
}
