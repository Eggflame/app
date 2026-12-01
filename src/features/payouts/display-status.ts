export type PayoutDisplayStatus =
  | "released"
  | "awaiting_payment"
  | "awaiting_sign_off"
  | "pending";

/**
 * "pending" keeps its stored meaning for filters and links: invoice paid, no
 * transfer yet. The display splits it by who has to act next, in the order
 * of the facts an admin can change.
 */
export function payoutDisplayStatus(facts: {
  stripeTransferId: string | null;
  invoiceStatus: string | null | undefined;
  deliverableStatus: string | null | undefined;
}): PayoutDisplayStatus {
  if (facts.stripeTransferId) return "released";
  if (facts.invoiceStatus !== "paid") return "awaiting_payment";
  if (facts.deliverableStatus !== "approved") return "awaiting_sign_off";
  return "pending";
}
