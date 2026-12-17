import type { CampaignStatus } from "@/features/campaigns/status";
import type { DeliverableStatus } from "@/features/deliverables/status";
import {
  isInvoiceRefundedOrCredited,
  releasablePayoutGate,
} from "@/features/payouts/eligibility";
import { isSelfBillingRetryable } from "@/features/payouts/transfer-state";
import type { Cents } from "@/lib/money";

export type WaitingOn =
  | { kind: "release"; count: number }
  | { kind: "blocked"; count: number }
  | { kind: "review"; count: number }
  | { kind: "invoice" }
  | { kind: "fix-invoice" }
  | { kind: "fix-self-billing" }
  | null;

export function isUnresolvableInvoiceStatus(status: string | null): boolean {
  return status === "uncollectible" || status === "void";
}

type WaitingOnLineItem = {
  amount: Cents;
  deliverable: { status: DeliverableStatus } | null;
  payout: {
    stripeTransferId: string | null;
    stripeTransferAmount: Cents | null;
    transferAmountReversed: Cents | null;
    selfBillingStatus: "pending" | "issued" | "failed";
  } | null;
};

export type DeriveWaitingOnInput = {
  status: CampaignStatus;
  archived: boolean;
  invoice: {
    stripeInvoiceStatus: string | null;
    fundsAvailableAt: Date | null;
    amountRefunded: Cents | null;
    amountCredited: Cents | null;
  } | null;
  lineItems: WaitingOnLineItem[];
};

/**
 * Work-queue signal for the admin campaigns table. Mirrors the priority
 * ladder in `deriveNextAction` (the campaign detail page's "Next up" card)
 * so both surfaces agree on what a campaign is waiting on.
 */
export function deriveWaitingOn(input: DeriveWaitingOnInput): WaitingOn {
  if (input.status === "draft" || input.status === "cancelled") return null;

  const invoiceStatus = input.invoice?.stripeInvoiceStatus ?? null;
  if (!input.invoice || invoiceStatus === "draft") {
    return input.archived ? null : { kind: "fix-invoice" };
  }

  if (isUnresolvableInvoiceStatus(invoiceStatus)) {
    return input.archived ? null : { kind: "fix-invoice" };
  }

  const pendingReview = input.lineItems.filter(
    (li) => li.deliverable != null && li.deliverable.status !== "approved",
  );
  if (input.status === "active" && pendingReview.length > 0) {
    if (input.archived) return null;
    return { kind: "review", count: pendingReview.length };
  }

  if (
    input.lineItems.some(
      (li) => li.payout != null && isSelfBillingRetryable(li.payout),
    )
  ) {
    return { kind: "fix-self-billing" };
  }

  const releasable = input.lineItems.filter((li) => {
    if (!li.payout) return false;
    return releasablePayoutGate({
      payout: li.payout,
      invoice: input.invoice,
      deliverable: li.deliverable,
      lineItem: { amount: li.amount },
    }).eligible;
  });
  if (releasable.length > 0) {
    if (input.archived) return null;
    return { kind: "release", count: releasable.length };
  }

  if (input.invoice?.stripeInvoiceStatus !== "paid") {
    return { kind: "invoice" };
  }

  if (isInvoiceRefundedOrCredited(input.invoice)) {
    const blocked = input.lineItems.filter(
      (li) =>
        li.payout &&
        !li.payout.stripeTransferId &&
        li.deliverable?.status === "approved" &&
        li.amount > 0,
    );
    if (blocked.length > 0) return { kind: "blocked", count: blocked.length };
  }

  return null;
}
