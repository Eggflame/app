import { canIssueReplacementInvoice } from "@/features/campaigns/replacement-gate";
import type { CampaignStatus } from "@/features/campaigns/status";
import { isUnresolvableInvoiceStatus } from "@/features/campaigns/waiting-on";
import { isInvoiceRefundedOrCredited } from "@/features/payouts/eligibility";
import { type Cents, sumCents } from "@/lib/money";
import { willAutoRelease } from "./derive-row-action";
import { isRowPayoutReleased, isRowSelfBillingRetryable } from "./row-status";
import type { InvoiceSummary, SettlementRow } from "./types";

export type NextAction =
  | { kind: "cancelled" }
  | { kind: "activate-draft"; disabled: boolean }
  | { kind: "invoice-missing" }
  | { kind: "invoice-draft" }
  | { kind: "archived-invoice" }
  | { kind: "invoice-unresolvable"; replaceable: boolean }
  | { kind: "self-billed-failed"; payoutId: string; creatorName: string }
  | {
      kind: "release-payouts";
      payoutIds: string[];
      creatorNames: string[];
      sumCents: Cents;
    }
  | {
      kind: "approve-deliverables";
      deliverableIds: string[];
      awaitingPayment: boolean;
      autoRelease: boolean;
    }
  | { kind: "archived"; pendingCount: number }
  | { kind: "archived-release"; payoutCount: number }
  | { kind: "waiting-on-payment" }
  | {
      kind: "payouts-blocked";
      payouts: { payoutId: string; creatorName: string }[];
    }
  | { kind: "settled"; pendingSelfBilled: number };

/**
 * Settlement-critical priority ladder: exactly one recommended action at a
 * time, evaluated top to bottom. A branch only fires once every earlier
 * branch has been ruled out.
 *
 * `approve-deliverables` ranks above `self-billed-failed` and
 * `release-payouts`: sign-off blocks settlement the longest, so remaining
 * approvals surface ahead of self-billing cleanup and releases.
 */
export function deriveNextAction({
  campaignStatus,
  locked,
  invoice,
  rows,
  invoiceTotal = sumCents(),
}: {
  campaignStatus: CampaignStatus;
  locked: boolean;
  invoice: InvoiceSummary | null;
  rows: SettlementRow[];
  /** Subtotal plus platform fee. Only consulted for a draft campaign, to gate activation on a positive total rather than on row count. */
  invoiceTotal?: Cents;
}): NextAction {
  const invoiceStatus = invoice?.stripeInvoiceStatus ?? null;

  if (campaignStatus === "cancelled") return { kind: "cancelled" };

  if (campaignStatus === "draft") {
    return { kind: "activate-draft", disabled: invoiceTotal <= 0 };
  }

  if (!invoice || invoiceStatus === "draft") {
    if (locked) return { kind: "archived-invoice" };
    return invoice ? { kind: "invoice-draft" } : { kind: "invoice-missing" };
  }

  if (isUnresolvableInvoiceStatus(invoiceStatus)) {
    return {
      kind: "invoice-unresolvable",
      replaceable: canIssueReplacementInvoice({
        status: campaignStatus,
        archived: locked,
        hasReleasedPayout: rows.some(isRowPayoutReleased),
        latestInvoiceStatus: invoiceStatus,
      }).ok,
    };
  }

  const pendingDeliverables = rows.filter(
    (
      r,
    ): r is SettlementRow & {
      deliverable: NonNullable<SettlementRow["deliverable"]>;
    } => r.deliverable != null && r.deliverable.status !== "approved",
  );
  if (campaignStatus === "active" && pendingDeliverables.length > 0) {
    if (locked) {
      return { kind: "archived", pendingCount: pendingDeliverables.length };
    }
    return {
      kind: "approve-deliverables",
      deliverableIds: pendingDeliverables.map((r) => r.deliverable.id),
      awaitingPayment: invoiceStatus !== "paid",
      autoRelease: pendingDeliverables.some(willAutoRelease),
    };
  }

  const failedRow = rows.find(isRowSelfBillingRetryable);
  if (failedRow?.payout) {
    return {
      kind: "self-billed-failed",
      payoutId: failedRow.payout.id,
      creatorName: failedRow.creatorName,
    };
  }

  const eligibleRows = rows.filter(
    (
      r,
    ): r is SettlementRow & { payout: NonNullable<SettlementRow["payout"]> } =>
      r.eligible && Boolean(r.payout),
  );
  if (eligibleRows.length > 0) {
    if (locked) {
      return { kind: "archived-release", payoutCount: eligibleRows.length };
    }
    return {
      kind: "release-payouts",
      payoutIds: eligibleRows.map((r) => r.payout.id),
      creatorNames: eligibleRows.map((r) => r.creatorName),
      sumCents: sumCents(...eligibleRows.map((r) => r.amountCents)),
    };
  }

  if (invoiceStatus !== "paid") return { kind: "waiting-on-payment" };

  if (isInvoiceRefundedOrCredited(invoice)) {
    const blocked = rows.flatMap((r) =>
      r.payout &&
      !r.payout.transferId &&
      r.deliverable?.status === "approved" &&
      r.amountCents > 0
        ? [{ payoutId: r.payout.id, creatorName: r.creatorName }]
        : [],
    );
    if (blocked.length > 0) {
      return { kind: "payouts-blocked", payouts: blocked };
    }
  }

  const pendingSelfBilled = rows.filter(
    (r) => isRowPayoutReleased(r) && r.payout?.selfBilling === "pending",
  ).length;
  return { kind: "settled", pendingSelfBilled };
}
