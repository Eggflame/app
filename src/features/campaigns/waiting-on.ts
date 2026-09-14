import type { CampaignStatus } from "@/features/campaigns/status";
import type { DeliverableStatus } from "@/features/deliverables/status";
import {
  pendingFundsReason,
  releasablePayoutGate,
} from "@/features/payouts/eligibility";

export type WaitingOn =
  | { kind: "release"; count: number }
  | { kind: "review"; count: number }
  | { kind: "funds"; availableAt: Date }
  | { kind: "invoice" }
  | null;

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
  } | null;
  lineItems: WaitingOnLineItem[];
};

/**
 * Work-queue signal for the admin campaigns table. Mirrors the priority
 * ladder in `deriveNextAction` (the campaign detail page's "Next up" card)
 * so both surfaces agree on what a campaign is waiting on.
 */
export function deriveWaitingOn(
  input: DeriveWaitingOnInput,
  now: Date = new Date(),
): WaitingOn {
  if (input.status !== "active") return null;

  const pendingReview = input.lineItems.filter(
    (li) => li.deliverable != null && li.deliverable.status !== "approved",
  );
  if (pendingReview.length > 0) {
    return { kind: "review", count: pendingReview.length };
  }

  const releasable = input.lineItems.filter((li) => {
    if (!li.payout) return false;
    return releasablePayoutGate(
      {
        payout: li.payout,
        invoice: input.invoice,
        deliverable: li.deliverable,
        lineItem: { amount: li.amount },
      },
      now,
    ).eligible;
  });
  if (releasable.length > 0) {
    return { kind: "release", count: releasable.length };
  }

  if (!input.invoice || input.invoice.stripeInvoiceStatus !== "paid") {
    return { kind: "invoice" };
  }

  const fundsAvailableAt = input.invoice.fundsAvailableAt;
  const fundsReason = pendingFundsReason(fundsAvailableAt, now);
  const hasUnpaidPayout = input.lineItems.some(
    (li) => li.payout && !li.payout.stripeTransferId,
  );
  if (fundsReason && fundsAvailableAt && hasUnpaidPayout) {
    return { kind: "funds", availableAt: fundsAvailableAt };
  }

  return null;
}
