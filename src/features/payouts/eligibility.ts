import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import { formatDate } from "@/lib/format";

/**
 * UI gate mirroring server-side preconditions in `releasePayout`. Order
 * matches the server so the first failing gate surfaces the most actionable
 * tooltip. Stripe-verified and self-billing checks need live Stripe state
 * and run server-side only — see `creatorPayoutEligibility`.
 */
export type ReleasablePayoutGateInput = {
  payout: { stripeTransferId: string | null };
  invoice: {
    stripeInvoiceStatus: string | null;
    fundsAvailableAt: Date | null;
  } | null;
  deliverable: { status: string } | null;
  lineItem: { amount: number } | null;
};

/**
 * Reason to keep waiting when Stripe has not made the brand-invoice funds
 * available on the platform balance yet, or null when there is nothing to wait
 * for. A missing date means the payment never hit the balance (out of band).
 */
export function pendingFundsReason(
  fundsAvailableAt: Date | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!fundsAvailableAt) return null;
  if (fundsAvailableAt.getTime() <= now.getTime()) return null;
  return `Funds available on ${formatDate(fundsAvailableAt)}`;
}

export type PayoutEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

export function releasablePayoutGate(
  input: ReleasablePayoutGateInput,
  now: Date = new Date(),
): PayoutEligibility {
  if (input.payout.stripeTransferId) {
    return { eligible: false, reason: "Payout already released" };
  }
  if (input.deliverable?.status !== "approved") {
    return {
      eligible: false,
      reason: "Approve the deliverable before releasing this payout",
    };
  }
  if (input.invoice?.stripeInvoiceStatus !== "paid") {
    return { eligible: false, reason: "Invoice must be paid first" };
  }
  const pendingFunds = pendingFundsReason(input.invoice.fundsAvailableAt, now);
  if (pendingFunds) {
    return { eligible: false, reason: pendingFunds };
  }
  const amount = input.lineItem?.amount ?? 0;
  if (amount <= 0) {
    return {
      eligible: false,
      reason: "Payout amount must be greater than 0",
    };
  }
  return { eligible: true };
}

/**
 * Server-side: combines the live Stripe-verified check with the self-billing
 * data-readiness checks. Callers must already know the creator has a Stripe
 * account; the verified gate fails first if it doesn't.
 */
export function creatorPayoutEligibility(input: {
  creator: {
    selfBillingAgreedAt: Date | null;
    taxCountry: string | null;
    organization: { name: string };
  };
  stripeAccount: CreatorStripeAccount;
}): PayoutEligibility {
  const { creator, stripeAccount } = input;
  if (!stripeAccount.isVerified) {
    return {
      eligible: false,
      reason: `Creator "${creator.organization.name}" is not verified on Stripe. Outstanding requirements: ${stripeAccount.currentlyDue.join(", ") || "account not fully configured"}`,
    };
  }
  if (!creator.selfBillingAgreedAt) {
    return {
      eligible: false,
      reason: "Creator has not agreed to self-billing",
    };
  }
  if (!creator.taxCountry) {
    return {
      eligible: false,
      reason: "Creator has not provided a tax country",
    };
  }
  return { eligible: true };
}
