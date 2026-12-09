import type { CreatorStripeAccount } from "@/features/creators/stripe-account";
import { isStripeHeldSettlementCurrency } from "@/features/payouts/settlement-currency";
import type { Invoice } from "@/generated/prisma/client";
import { asCents, type Cents } from "@/lib/money";

/**
 * UI gate mirroring server-side preconditions in `releasePayout`. Order
 * matches the server so the first failing gate surfaces the most actionable
 * tooltip. Stripe-verified and self-billing checks need live Stripe state
 * and run server-side only — see `creatorPayoutEligibility`. The invoice's
 * `fundsAvailableAt` is informational only: a payout is releasable as soon as
 * the platform balance can cover it, even if this invoice's own payment
 * hasn't settled yet.
 */
export type ReleasablePayoutGateInput = {
  payout: { stripeTransferId: string | null };
  invoice: {
    stripeInvoiceStatus: string | null;
    fundsAvailableAt: Date | null;
    amountRefunded: Cents | null;
    amountCredited: Cents | null;
  } | null;
  deliverable: { status: string } | null;
  lineItem: { amount: Cents } | null;
};

export type PayoutEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

export const INVOICE_ADJUSTED_REASON =
  "The brand invoice was refunded or credited. Review the campaign before releasing payouts.";

export function storedInvoiceAdjustments(
  invoice: Pick<Invoice, "amountRefunded" | "amountCredited">,
): { amountRefunded: Cents | null; amountCredited: Cents | null } {
  return {
    amountRefunded: asCents(invoice.amountRefunded),
    amountCredited: asCents(invoice.amountCredited),
  };
}

export function isInvoiceRefundedOrCredited(
  invoice: {
    amountRefunded?: Cents | null;
    amountCredited?: Cents | null;
  } | null,
): boolean {
  return (
    (invoice?.amountRefunded ?? 0) > 0 || (invoice?.amountCredited ?? 0) > 0
  );
}

export function releaseBlockers(input: ReleasablePayoutGateInput): string[] {
  if (input.payout.stripeTransferId) return ["Payout already released"];
  const blockers: string[] = [];
  if (input.deliverable?.status !== "approved") {
    blockers.push("Approve the deliverable before releasing this payout");
  }
  if (input.invoice?.stripeInvoiceStatus !== "paid") {
    blockers.push("Invoice must be paid first");
  }
  if (isInvoiceRefundedOrCredited(input.invoice)) {
    blockers.push(INVOICE_ADJUSTED_REASON);
  }
  if ((input.lineItem?.amount ?? 0) <= 0) {
    blockers.push("Payout amount must be greater than 0");
  }
  return blockers;
}

export function releasablePayoutGate(
  input: ReleasablePayoutGateInput,
): PayoutEligibility {
  const [reason] = releaseBlockers(input);
  return reason ? { eligible: false, reason } : { eligible: true };
}

export function canReleaseBeforeInvoicePaid(
  input: ReleasablePayoutGateInput & { currency: string },
): boolean {
  if (input.payout.stripeTransferId) return false;
  if (input.deliverable?.status !== "approved") return false;
  if (input.invoice?.stripeInvoiceStatus !== "open") return false;
  if (isInvoiceRefundedOrCredited(input.invoice)) return false;
  if ((input.lineItem?.amount ?? 0) <= 0) return false;
  return isStripeHeldSettlementCurrency(input.currency);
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
