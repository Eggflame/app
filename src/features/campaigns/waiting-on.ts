import type { CampaignStatus } from "@/features/campaigns/status";
import type { DeliverableStatus } from "@/features/deliverables/status";
import { releasablePayoutGate } from "@/features/payouts/eligibility";

export type WaitingOn =
  | { kind: "release"; count: number }
  | { kind: "review"; count: number }
  | { kind: "invoice" }
  | { kind: "fix-invoice" }
  | null;

export function isUnresolvableInvoiceStatus(status: string | null): boolean {
  return status === "uncollectible" || status === "void";
}

type WaitingOnLineItem = {
  amount: number;
  deliverable: { status: DeliverableStatus } | null;
  payout: { stripeTransferId: string | null } | null;
};

export type DeriveWaitingOnInput = {
  status: CampaignStatus;
  invoice: {
    stripeInvoiceStatus: string | null;
    fundsAvailableAt: Date | null;
    amountRefunded: number | null;
    amountCredited: number | null;
  } | null;
  lineItems: WaitingOnLineItem[];
};

/**
 * Work-queue signal for the admin campaigns table. Mirrors the priority
 * ladder in `deriveNextAction` (the campaign detail page's "Next up" card)
 * so both surfaces agree on what a campaign is waiting on.
 */
export function deriveWaitingOn(input: DeriveWaitingOnInput): WaitingOn {
  if (input.status !== "active") return null;

  if (
    !input.invoice ||
    isUnresolvableInvoiceStatus(input.invoice.stripeInvoiceStatus)
  ) {
    return { kind: "fix-invoice" };
  }

  const pendingReview = input.lineItems.filter(
    (li) => li.deliverable != null && li.deliverable.status !== "approved",
  );
  if (pendingReview.length > 0) {
    return { kind: "review", count: pendingReview.length };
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
    return { kind: "release", count: releasable.length };
  }

  if (input.invoice?.stripeInvoiceStatus !== "paid") {
    return { kind: "invoice" };
  }

  return null;
}
