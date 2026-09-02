import type { CampaignStatus } from "@/features/campaigns/status";
import { pendingFundsReason } from "@/features/payouts/eligibility";
import { willAutoRelease } from "./derive-row-action";
import type { InvoiceSummary, SettlementRow } from "./types";

export type NextAction =
  | { kind: "cancelled" }
  | { kind: "activate-draft"; disabled: boolean }
  | { kind: "invoice-missing" }
  | { kind: "invoice-unresolvable" }
  | { kind: "self-billed-failed"; payoutId: string; creatorName: string }
  | {
      kind: "release-payouts";
      payoutIds: string[];
      creatorNames: string[];
      sumCents: number;
    }
  | {
      kind: "approve-deliverables";
      deliverableIds: string[];
      awaitingPayment: boolean;
      autoRelease: boolean;
    }
  | { kind: "waiting-on-payment" }
  | { kind: "waiting-on-funds"; reason: string }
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
  invoice,
  rows,
}: {
  campaignStatus: CampaignStatus;
  invoice: InvoiceSummary | null;
  rows: SettlementRow[];
}): NextAction {
  const invoiceStatus = invoice?.stripeInvoiceStatus ?? null;

  if (campaignStatus === "cancelled") return { kind: "cancelled" };

  if (campaignStatus === "draft") {
    return { kind: "activate-draft", disabled: rows.length === 0 };
  }

  if (!invoice) return { kind: "invoice-missing" };

  if (invoiceStatus === "uncollectible" || invoiceStatus === "void") {
    return { kind: "invoice-unresolvable" };
  }

  const pendingDeliverables = rows.filter(
    (
      r,
    ): r is SettlementRow & {
      deliverable: NonNullable<SettlementRow["deliverable"]>;
    } => r.deliverable != null && r.deliverable.status !== "approved",
  );
  if (campaignStatus === "active" && pendingDeliverables.length > 0) {
    return {
      kind: "approve-deliverables",
      deliverableIds: pendingDeliverables.map((r) => r.deliverable.id),
      awaitingPayment: invoiceStatus !== "paid",
      autoRelease: pendingDeliverables.some(willAutoRelease),
    };
  }

  const failedRow = rows.find((r) => r.payout?.selfBilling === "failed");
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
    return {
      kind: "release-payouts",
      payoutIds: eligibleRows.map((r) => r.payout.id),
      creatorNames: eligibleRows.map((r) => r.creatorName),
      sumCents: eligibleRows.reduce((acc, r) => acc + r.amountCents, 0),
    };
  }

  if (invoiceStatus !== "paid") return { kind: "waiting-on-payment" };

  const pendingFunds = pendingFundsReason(invoice.fundsAvailableAt);
  if (pendingFunds && rows.some((r) => r.payout && !r.payout.transferId)) {
    return { kind: "waiting-on-funds", reason: pendingFunds };
  }

  const pendingSelfBilled = rows.filter(
    (r) => r.payout?.transferId && r.payout.selfBilling === "pending",
  ).length;
  return { kind: "settled", pendingSelfBilled };
}
