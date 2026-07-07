"use client";

import { toast } from "sonner";

interface BulkResult {
  attempted: number;
  succeeded: number;
  failed: { length: number };
}

/**
 * Shared success/partial-failure toast copy for the bulk deliverable-approve
 * and payout-release actions, whose `{ attempted, succeeded, failed }` result
 * shape is otherwise duplicated at every call site. Spread into `useAction`
 * or `useOptimisticAction` options.
 */
function bulkSettlementToasts({
  verb,
  noun,
  errorMessage,
}: {
  verb: string;
  noun: string;
  errorMessage: string;
}) {
  return {
    onSuccess: ({ data }: { data?: BulkResult }) => {
      if (!data) return;
      if (data.failed.length > 0) {
        toast.warning(
          `${verb} ${data.succeeded} of ${data.attempted} · ${data.failed.length} failed`,
        );
      } else {
        toast.success(
          `${verb} ${data.succeeded} ${noun}${data.succeeded === 1 ? "" : "s"}`,
        );
      }
    },
    onError: ({ error }: { error: { serverError?: string } }) =>
      toast.error(error.serverError ?? errorMessage),
  };
}

export const approveDeliverableToasts = bulkSettlementToasts({
  verb: "Approved",
  noun: "deliverable",
  errorMessage: "Failed to approve deliverables",
});

export const releasePayoutToasts = bulkSettlementToasts({
  verb: "Released",
  noun: "payout",
  errorMessage: "Failed to release payouts",
});
