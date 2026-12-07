import { formatCurrency, formatDate } from "@/lib/format";
import { isRowPayoutReleased } from "./row-status";
import type { SettlementRow } from "./types";

export type ApprovedStage =
  | { state: "done"; fact: string | null }
  | { state: "current"; fact: string }
  | { state: "pending"; fact: null };

export type ReleasedStage =
  | { state: "done"; fact: string; transferUrl: string | null }
  | { state: "error"; fact: string; transferUrl: string | null }
  | { state: "loading"; fact: string }
  | { state: "pending"; fact: string | null }
  | { state: "waiting"; lead: string; invoiceHref: string | null }
  | {
      state: "current";
      fact: string;
      releasable: boolean;
      ineligibleReason: string | null;
    };

export type SelfBilledStage =
  | {
      state: "done";
      fact: string | null;
      invoiceUrl: string | null;
      invoiceNumber: string | null;
    }
  | { state: "error"; fact: string }
  | { state: "pending"; fact: string | null };

export type SettlementStages = {
  approved: ApprovedStage;
  released: ReleasedStage;
  selfBilled: SelfBilledStage;
};

export type StageDates = {
  approvedAt: Date | null;
  releasedAt: Date | null;
  invoicedAt: Date | null;
};

function withEstimate(estimate: string | null, state: string): string {
  if (estimate) return `${estimate} · ${state}`;
  return state.charAt(0).toUpperCase() + state.slice(1);
}

export function deriveSettlementStages(
  row: Pick<
    SettlementRow,
    | "deliverable"
    | "payout"
    | "eligible"
    | "invoicePaid"
    | "fundsAvailableAt"
    | "campaignCancelled"
  >,
  {
    active,
    releasing,
    amountLabel,
    estimate,
    invoiceHref,
    dates,
    locale,
  }: {
    active: boolean;
    releasing: boolean;
    amountLabel: string;
    estimate: string | null;
    invoiceHref: string | null;
    dates: StageDates;
    locale: string;
  },
): SettlementStages {
  const approved = row.deliverable?.status === "approved";
  const transferred = Boolean(row.payout?.transferId);
  const reversed = transferred && !isRowPayoutReleased(row);
  const selfBilling = row.payout?.selfBilling ?? "pending";
  const dateOf = (date: Date | null) =>
    date ? formatDate(date, { locale }) : null;

  const approvedStage: ApprovedStage = approved
    ? { state: "done", fact: dateOf(dates.approvedAt) }
    : active
      ? { state: "current", fact: "Waiting on your review" }
      : { state: "pending", fact: null };

  const transferAmountLabel =
    row.payout?.transferAmount != null && row.payout.transferCurrency != null
      ? formatCurrency(row.payout.transferAmount, row.payout.transferCurrency)
      : amountLabel;

  let releasedStage: ReleasedStage;
  if (reversed) {
    releasedStage = {
      state: "error",
      fact: `${transferAmountLabel} reversed`,
      transferUrl: row.payout?.transferUrl ?? null,
    };
  } else if (transferred) {
    releasedStage = {
      state: "done",
      fact: [dateOf(dates.releasedAt), `${transferAmountLabel} credited`]
        .filter(Boolean)
        .join(" · "),
      transferUrl: row.payout?.transferUrl ?? null,
    };
  } else if (row.campaignCancelled) {
    releasedStage = { state: "pending", fact: null };
  } else if (releasing) {
    releasedStage = { state: "loading", fact: "Transferring…" };
  } else if (!approved) {
    releasedStage = {
      state: "pending",
      fact: withEstimate(
        estimate,
        `after approval${row.invoicePaid ? "" : " and invoice payment"}`,
      ),
    };
  } else if (!row.invoicePaid) {
    releasedStage = {
      state: "waiting",
      lead: withEstimate(estimate, "waiting on the"),
      invoiceHref,
    };
  } else {
    releasedStage = {
      state: "current",
      fact: withEstimate(estimate, "invoice paid"),
      releasable: row.eligible,
      ineligibleReason: row.eligible
        ? null
        : "Payout amount must be greater than 0",
    };
  }

  const selfBilledStage: SelfBilledStage =
    selfBilling === "issued"
      ? {
          state: "done",
          fact: dateOf(dates.invoicedAt),
          invoiceUrl: row.payout?.selfBilledUrl ?? null,
          invoiceNumber: row.payout?.selfBilledNumber ?? null,
        }
      : selfBilling === "failed"
        ? { state: "error", fact: "Issuance failed after the transfer" }
        : row.campaignCancelled || reversed
          ? { state: "pending", fact: null }
          : { state: "pending", fact: "Issues automatically after release" };

  return {
    approved: approvedStage,
    released: releasedStage,
    selfBilled: selfBilledStage,
  };
}

export type RailAmount = {
  caption: string | null;
  tone: "muted" | "destructive";
  struck: boolean;
};

export function deriveRailAmount(
  row: Pick<
    SettlementRow,
    "payout" | "campaignCancelled" | "payoutMode" | "creatorName"
  >,
): RailAmount {
  if (row.payout?.transferId && !isRowPayoutReleased(row)) {
    return {
      caption: `Transfer to ${row.creatorName} reversed`,
      tone: "destructive",
      struck: false,
    };
  }
  if (row.payout?.selfBilling === "failed") {
    return {
      caption: `Paid to ${row.creatorName}. Self-billed invoice failed.`,
      tone: "destructive",
      struck: false,
    };
  }
  if (row.payout?.transferId) {
    return {
      caption: `Paid to ${row.creatorName}`,
      tone: "muted",
      struck: false,
    };
  }
  if (row.campaignCancelled) {
    return { caption: null, tone: "muted", struck: true };
  }
  return {
    caption:
      row.payoutMode === "auto"
        ? `Payout to ${row.creatorName}, auto on release`
        : `Payout to ${row.creatorName}, manual release`,
    tone: "muted",
    struck: false,
  };
}
