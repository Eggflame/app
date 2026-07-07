"use client";

import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { createContext, type ReactNode, useContext, useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { adminBulkApproveDeliverablesAction } from "@/features/deliverables/actions";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import {
  approveDeliverablesConfirm,
  approveDeliverableToasts,
  type BulkConfirmCopy,
  releasePayoutsConfirm,
  releasePayoutToasts,
} from "./bulk-settlement";

interface BulkSettlement {
  confirmApprove: (input: {
    deliverableIds: string[];
    autoRelease: boolean;
    onConfirmed?: () => void;
  }) => void;
  approvePending: boolean;
  /** Deliverable ids optimistically shown as approved while the action is in flight. */
  approvingIds: ReadonlySet<string>;
  confirmRelease: (input: {
    payoutIds: string[];
    creatorNames: string[];
    sumLabel: string;
    onConfirmed?: () => void;
  }) => void;
  releasePending: boolean;
}

const BulkSettlementContext = createContext<BulkSettlement | null>(null);

/**
 * Owns the bulk approve/release actions and their shared confirm dialog for
 * one campaign's settlement view, so every trigger (next-action card, bulk
 * action bar) shares the same pending and optimistic state, and rows flip to
 * approved no matter where the bulk approve started.
 */
export function BulkSettlementProvider({ children }: { children: ReactNode }) {
  const [confirm, setConfirm] = useState<{
    copy: BulkConfirmCopy;
    run: () => void;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const bulkApprove = useOptimisticAction(adminBulkApproveDeliverablesAction, {
    currentState: { approvingIds: [] as string[] },
    updateFn: (_state, input) => ({ approvingIds: input.deliverableIds }),
    ...approveDeliverableToasts,
  });
  const bulkRelease = useAction(
    adminBulkReleasePayoutsAction,
    releasePayoutToasts,
  );

  const requestConfirm = (copy: BulkConfirmCopy, run: () => void) => {
    setConfirm({ copy, run });
    setConfirmOpen(true);
  };

  return (
    <BulkSettlementContext.Provider
      value={{
        confirmApprove: ({ deliverableIds, autoRelease, onConfirmed }) =>
          requestConfirm(
            approveDeliverablesConfirm(deliverableIds.length, autoRelease),
            () => {
              bulkApprove.execute({ deliverableIds });
              onConfirmed?.();
            },
          ),
        approvePending: bulkApprove.isPending,
        approvingIds: new Set(bulkApprove.optimisticState.approvingIds),
        confirmRelease: ({ payoutIds, creatorNames, sumLabel, onConfirmed }) =>
          requestConfirm(
            releasePayoutsConfirm(payoutIds.length, sumLabel, creatorNames),
            () => {
              bulkRelease.execute({ payoutIds });
              onConfirmed?.();
            },
          ),
        releasePending: bulkRelease.isPending,
      }}
    >
      {children}
      {confirm && (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={confirm.copy.title}
          description={confirm.copy.description}
          confirmLabel={confirm.copy.confirmLabel}
          onConfirm={confirm.run}
        />
      )}
    </BulkSettlementContext.Provider>
  );
}

export function useBulkSettlement() {
  const ctx = useContext(BulkSettlementContext);
  if (!ctx) {
    throw new Error(
      "useBulkSettlement must be used inside BulkSettlementProvider",
    );
  }
  return ctx;
}
