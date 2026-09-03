"use client";

import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import {
  createContext,
  type ReactNode,
  useContext,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  adminApproveDeliverableAction,
  adminBulkApproveDeliverablesAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import {
  approveDeliverablesConfirm,
  approveDeliverableToasts,
  type BulkConfirmCopy,
  releasePayoutsConfirm,
  releasePayoutToasts,
} from "./bulk-settlement";

type SingleDeliverableInput = { deliverableId: string; creatorName: string };

interface SettlementActions {
  confirmApprove: (input: {
    deliverableIds: string[];
    autoRelease: boolean;
    onConfirmed?: () => void;
  }) => void;
  approveOne: (input: SingleDeliverableInput) => void;
  undoApproval: (input: SingleDeliverableInput) => void;
  approvePending: boolean;
  /** Deliverable ids optimistically shown as approved while an approve is in flight. */
  approvingIds: ReadonlySet<string>;
  /** Deliverable ids optimistically shown as pending while an undo is in flight. */
  revertingIds: ReadonlySet<string>;
  confirmRelease: (input: {
    payoutIds: string[];
    creatorNames: string[];
    sumLabel: string;
    onConfirmed?: () => void;
  }) => void;
  releasePending: boolean;
}

const SettlementActionsContext = createContext<SettlementActions | null>(null);

/**
 * Owns the approve and release actions and their shared confirm dialog for
 * one campaign's settlement view, so every trigger (next-action card, row
 * menu, bulk action bar) shares the same pending and optimistic state, and
 * rows flip to approved no matter where the approve started.
 */
export function SettlementActionsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [confirm, setConfirm] = useState<{
    copy: BulkConfirmCopy;
    run: () => void;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const creatorNames = useRef(new Map<string, string>());

  const bulkApprove = useOptimisticAction(adminBulkApproveDeliverablesAction, {
    currentState: { approvingIds: [] as string[] },
    updateFn: (_state, input) => ({ approvingIds: input.deliverableIds }),
    ...approveDeliverableToasts,
  });
  const bulkRelease = useAction(
    adminBulkReleasePayoutsAction,
    releasePayoutToasts,
  );
  const approve = useAction(adminApproveDeliverableAction, {
    onSuccess: ({ input }) =>
      toast.success(
        `Approved ${creatorNames.current.get(input.deliverableId)}'s deliverable`,
      ),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to approve deliverable"),
  });
  const unapprove = useAction(adminUnapproveDeliverableAction, {
    onSuccess: ({ input }) =>
      toast.success(
        `Reverted ${creatorNames.current.get(input.deliverableId)}'s deliverable to pending`,
      ),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to un-approve deliverable"),
  });

  const requestConfirm = (copy: BulkConfirmCopy, run: () => void) => {
    setConfirm({ copy, run });
    setConfirmOpen(true);
  };

  const runSingle = (
    action: typeof approve | typeof unapprove,
    { deliverableId, creatorName }: SingleDeliverableInput,
  ) => {
    creatorNames.current.set(deliverableId, creatorName);
    action.execute({ deliverableId });
  };

  const approvingIds = new Set(bulkApprove.optimisticState.approvingIds);
  if (approve.isPending && approve.input) {
    approvingIds.add(approve.input.deliverableId);
  }
  const revertingIds = new Set<string>();
  if (unapprove.isPending && unapprove.input) {
    revertingIds.add(unapprove.input.deliverableId);
  }

  return (
    <SettlementActionsContext.Provider
      value={{
        confirmApprove: ({ deliverableIds, autoRelease, onConfirmed }) =>
          requestConfirm(
            approveDeliverablesConfirm(deliverableIds.length, autoRelease),
            () => {
              bulkApprove.execute({ deliverableIds });
              onConfirmed?.();
            },
          ),
        approveOne: (input) => runSingle(approve, input),
        undoApproval: (input) => runSingle(unapprove, input),
        approvePending: bulkApprove.isPending,
        approvingIds,
        revertingIds,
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
    </SettlementActionsContext.Provider>
  );
}

export function useSettlementActions() {
  const ctx = useContext(SettlementActionsContext);
  if (!ctx) {
    throw new Error(
      "useSettlementActions must be used inside SettlementActionsProvider",
    );
  }
  return ctx;
}
