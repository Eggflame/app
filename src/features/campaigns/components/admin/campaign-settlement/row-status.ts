import { statusLabel } from "@/components/shared/status-registry";
import { isPayoutReleased } from "@/features/payouts/transfer-state";
import type { SettlementRow } from "./types";

export function isRowPayoutReleased(
  row: Pick<SettlementRow, "payout">,
): boolean {
  return (
    row.payout != null &&
    isPayoutReleased({
      stripeTransferId: row.payout.transferId,
      stripeTransferAmount: row.payout.transferAmount,
      transferAmountReversed: row.payout.transferAmountReversed,
    })
  );
}

export function isRowSelfBillingRetryable(
  row: Pick<SettlementRow, "payout">,
): boolean {
  return row.payout?.selfBilling === "failed" && isRowPayoutReleased(row);
}

export type StatusTone = "muted" | "ready" | "failure";

export function statusPhrase(row: SettlementRow): {
  label: string;
  tone: StatusTone;
} {
  if (row.campaignCancelled) return { label: "Cancelled", tone: "muted" };
  if (row.payout?.transferId) {
    if (!isRowPayoutReleased(row)) {
      return { label: statusLabel("payout", "reversed"), tone: "failure" };
    }
    if ((row.payout.transferAmountReversed ?? 0) > 0) {
      return {
        label: statusLabel("payout", "partly_reversed"),
        tone: "muted",
      };
    }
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
  if (row.invoiceAdjusted)
    return { label: statusLabel("payout", "blocked"), tone: "failure" };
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
  if (row.campaignCancelled) return { label: "Cancelled", tone: "muted" };
  if (!row.deliverable) return { label: "No deliverable", tone: "muted" };
  if (row.deliverable.status === "approved")
    return { label: "Approved", tone: "muted" };
  return { label: "Awaiting sign-off", tone: "ready" };
}
