import { pendingFundsReason } from "@/features/payouts/eligibility";
import type { SettlementRow } from "./types";

/** 0-2 need admin action, 3 is waiting on someone else, 4 is settled. */
export function actionRank(row: SettlementRow): number {
  if (row.deliverable && row.deliverable.status !== "approved") return 0;
  if (row.payout?.selfBilling === "failed" && row.payout.transferId) return 1;
  if (row.eligible) return 2;
  if (!row.payout?.transferId) return 3;
  return 4;
}

export type StatusTone = "muted" | "ready" | "failure";

export function statusPhrase(row: SettlementRow): {
  label: string;
  tone: StatusTone;
} {
  if (row.payout?.transferId) {
    if (row.payout.selfBilling === "failed")
      return { label: "Released · self-billing failed", tone: "failure" };
    if (row.payout.selfBilling === "pending")
      return { label: "Released · self-billing pending", tone: "muted" };
    return { label: "Released · self-billed", tone: "muted" };
  }
  if (row.eligible) return { label: "Ready to release", tone: "ready" };
  if (row.deliverable?.status !== "approved")
    return { label: "Awaiting sign-off", tone: "muted" };
  if (!row.invoicePaid)
    return { label: "Awaiting invoice payment", tone: "muted" };
  const pendingFunds = pendingFundsReason(row.fundsAvailableAt);
  if (pendingFunds) return { label: pendingFunds, tone: "muted" };
  return { label: "Awaiting payout", tone: "muted" };
}

export function statusToneClass(tone: StatusTone) {
  if (tone === "failure") return "text-destructive";
  if (tone === "ready") return "text-foreground";
  return "text-muted-foreground";
}

/** Sign-off state only: the payouts view owns the money half of the story. */
export function deliverableStatusPhrase(row: SettlementRow): {
  label: string;
  tone: StatusTone;
} {
  if (!row.deliverable) return { label: "No deliverable", tone: "muted" };
  if (row.deliverable.status === "approved")
    return { label: "Approved", tone: "muted" };
  return { label: "Awaiting sign-off", tone: "ready" };
}
