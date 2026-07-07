"use client";

import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { createContext, type ReactNode, useContext } from "react";
import { adminBulkApproveDeliverablesAction } from "@/features/deliverables/actions";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import {
  approveDeliverableToasts,
  releasePayoutToasts,
} from "./bulk-settlement";

interface BulkSettlement {
  approve: (deliverableIds: string[]) => void;
  approvePending: boolean;
  /** Deliverable ids optimistically shown as approved while the action is in flight. */
  approvingIds: ReadonlySet<string>;
  release: (payoutIds: string[]) => void;
  releasePending: boolean;
}

const BulkSettlementContext = createContext<BulkSettlement | null>(null);

/**
 * Owns the bulk approve/release actions for one campaign's settlement view so
 * every trigger (next-action card, bulk action bar) shares the same pending
 * and optimistic state, and rows flip to approved no matter where the bulk
 * approve started.
 */
export function BulkSettlementProvider({ children }: { children: ReactNode }) {
  const bulkApprove = useOptimisticAction(adminBulkApproveDeliverablesAction, {
    currentState: { approvingIds: [] as string[] },
    updateFn: (_state, input) => ({ approvingIds: input.deliverableIds }),
    ...approveDeliverableToasts,
  });
  const bulkRelease = useAction(
    adminBulkReleasePayoutsAction,
    releasePayoutToasts,
  );

  return (
    <BulkSettlementContext.Provider
      value={{
        approve: (deliverableIds) => bulkApprove.execute({ deliverableIds }),
        approvePending: bulkApprove.isPending,
        approvingIds: new Set(bulkApprove.optimisticState.approvingIds),
        release: (payoutIds) => bulkRelease.execute({ payoutIds }),
        releasePending: bulkRelease.isPending,
      }}
    >
      {children}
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
