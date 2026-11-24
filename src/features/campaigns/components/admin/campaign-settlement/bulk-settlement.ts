"use client";

import { toast } from "sonner";

export interface BulkConfirmCopy {
  title: string;
  description: string;
  confirmLabel: string;
}

export function approveDeliverablesConfirm(
  count: number,
  autoRelease: boolean,
): BulkConfirmCopy {
  return {
    title: `Approve ${count} deliverable${count === 1 ? "" : "s"}?`,
    description: autoRelease
      ? "Creators on auto-payout are released immediately, and a fired transfer can't be undone."
      : "You can undo each until its payout transfer fires.",
    confirmLabel: `Approve ${count}`,
  };
}

export function releasePayoutsConfirm(
  count: number,
  sumLabel: string,
  creatorNames: string[],
): BulkConfirmCopy {
  return {
    title: `Release ${count} payout${count === 1 ? "" : "s"}?`,
    description: `This transfers ${sumLabel} to ${creatorNames.join(", ")} via Stripe. This action cannot be undone.`,
    confirmLabel: "Release now",
  };
}

interface BulkResult {
  attempted: number;
  succeeded: number;
  failed: { reason: string; creatorName?: string }[];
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
          {
            description: data.failed
              .map(({ creatorName, reason }) =>
                creatorName ? `${creatorName}: ${reason}` : reason,
              )
              .join("; "),
          },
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
