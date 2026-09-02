import { pendingFundsReason } from "@/features/payouts/eligibility";
import { formatCurrency } from "@/lib/format";
import type { SettlementRow } from "./types";

export type ApprovedStage =
  | { state: "done"; fact: string }
  | { state: "current"; fact: string }
  | { state: "pending"; fact: null };

export type ReleasedStage =
  | { state: "done"; fact: string; transferUrl: string | null }
  | { state: "loading"; fact: string }
  | { state: "pending"; fact: string }
  | { state: "waiting"; amountFragment: string; invoiceHref: string | null }
  | {
      state: "current";
      fact: string;
      releasable: boolean;
      ineligibleReason: string | null;
    };

export type SelfBilledStage =
  | { state: "done"; invoiceUrl: string | null; invoiceNumber: string | null }
  | { state: "error"; fact: string }
  | { state: "pending"; fact: string };

export type SettlementStages = {
  approved: ApprovedStage;
  released: ReleasedStage;
  selfBilled: SelfBilledStage;
};

export function deriveSettlementStages(
  row: Pick<
    SettlementRow,
    "deliverable" | "payout" | "eligible" | "invoicePaid" | "fundsAvailableAt"
  >,
  {
    active,
    releasing,
    amountFragment,
    invoiceHref,
  }: {
    active: boolean;
    releasing: boolean;
    amountFragment: string;
    invoiceHref: string | null;
  },
): SettlementStages {
  const approved = row.deliverable?.status === "approved";
  const released = Boolean(row.payout?.transferId);
  const selfBilling = row.payout?.selfBilling ?? "pending";

  const approvedStage: ApprovedStage = approved
    ? { state: "done", fact: "Approved" }
    : active
      ? { state: "current", fact: "Waiting on your review" }
      : { state: "pending", fact: null };

  let releasedStage: ReleasedStage;
  if (released) {
    const creditedLabel =
      row.payout?.transferAmount != null && row.payout.transferCurrency != null
        ? formatCurrency(row.payout.transferAmount, row.payout.transferCurrency)
        : amountFragment;
    releasedStage = {
      state: "done",
      fact: `${creditedLabel} credited`,
      transferUrl: row.payout?.transferUrl ?? null,
    };
  } else if (releasing) {
    releasedStage = { state: "loading", fact: "Transferring…" };
  } else if (!approved) {
    releasedStage = {
      state: "pending",
      fact: `${amountFragment} · after approval${row.invoicePaid ? "" : " and invoice payment"}`,
    };
  } else if (!row.invoicePaid) {
    releasedStage = { state: "waiting", amountFragment, invoiceHref };
  } else {
    const pendingFunds = pendingFundsReason(row.fundsAvailableAt);
    releasedStage = {
      state: "current",
      fact: pendingFunds
        ? `${amountFragment} · ${pendingFunds}`
        : `${amountFragment} · invoice paid`,
      releasable: row.eligible,
      ineligibleReason: row.eligible
        ? null
        : (pendingFunds ?? "Payout amount must be greater than 0"),
    };
  }

  const selfBilledStage: SelfBilledStage =
    selfBilling === "issued"
      ? {
          state: "done",
          invoiceUrl: row.payout?.selfBilledUrl ?? null,
          invoiceNumber: row.payout?.selfBilledNumber ?? null,
        }
      : selfBilling === "failed"
        ? { state: "error", fact: "Issuance failed after the transfer" }
        : { state: "pending", fact: "Issues automatically after release" };

  return {
    approved: approvedStage,
    released: releasedStage,
    selfBilled: selfBilledStage,
  };
}
