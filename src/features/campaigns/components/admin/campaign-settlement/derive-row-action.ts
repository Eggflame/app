import { DeliverableStatus } from "@/features/deliverables/status";
import { isRowSelfBillingRetryable } from "./row-status";
import type { SettlementRow } from "./types";

export type RowAction =
  | { kind: "retry"; payoutId: string }
  | { kind: "approve"; deliverableId: string; autoRelease: boolean }
  | { kind: "release"; payoutId: string }
  | { kind: "undo"; deliverableId: string };

/**
 * Approving this row fires the Stripe transfer immediately: the creator is on
 * auto-payout and the brand invoice is already paid, so `reconcileCampaign`
 * releases the instant every gate holds.
 */
export function willAutoRelease(
  row: Pick<SettlementRow, "payoutMode" | "invoicePaid" | "invoiceAdjusted">,
): boolean {
  return row.payoutMode === "auto" && row.invoicePaid && !row.invoiceAdjusted;
}

/**
 * A failed self-billed invoice always needs attention first, even on an
 * inactive campaign, since the payout already transferred.
 */
export function deriveRowAction(
  row: SettlementRow,
  active: boolean,
): RowAction | null {
  if (row.payout && isRowSelfBillingRetryable(row)) {
    return { kind: "retry", payoutId: row.payout.id };
  }
  if (!active || !row.deliverable) return null;
  if (row.deliverable.status !== "approved") {
    return {
      kind: "approve",
      deliverableId: row.deliverable.id,
      autoRelease: willAutoRelease(row),
    };
  }
  if (row.eligible && row.payout) {
    return { kind: "release", payoutId: row.payout.id };
  }
  if (!row.payout?.transferId) {
    return { kind: "undo", deliverableId: row.deliverable.id };
  }
  return null;
}

export function deriveOptimisticStatus(
  status: DeliverableStatus | null,
  { approving, reverting }: { approving: boolean; reverting: boolean },
): DeliverableStatus | null {
  if (status === null) return null;
  if (approving) return DeliverableStatus.approved;
  if (reverting) return DeliverableStatus.pending;
  return status;
}

export function deriveHeaderStatus(
  status: DeliverableStatus | null,
  campaignCancelled: boolean,
): string | undefined {
  if (campaignCancelled) return "cancelled";
  return status ?? undefined;
}
