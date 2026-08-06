"use client";

import { Check, EllipsisVertical, RotateCcw, Send, Undo2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CampaignStatus } from "@/features/campaigns/status";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency } from "@/lib/format";
import {
  deriveOptimisticStatus,
  deriveRowAction,
  type RowAction,
} from "./derive-row-action";
import { InlineEditPopover } from "./inline-edit-popover";
import { Pipeline } from "./pipeline";
import { TrackedLink } from "./tracked-link";
import type { SettlementRow } from "./types";

const rowVariants = {
  hidden: { opacity: 0, y: 4 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: "easeOut" as const },
  },
};

export function CreatorRow({
  row,
  bulkApproving,
  currency,
  campaignStatus,
  interactive,
  checked,
  onCheck,
}: {
  row: SettlementRow;
  bulkApproving: boolean;
  currency: string;
  campaignStatus: CampaignStatus;
  interactive: boolean;
  checked: boolean;
  onCheck: (checked: boolean) => void;
}) {
  const [flash, setFlash] = useState(false);

  const deliverableId = row.deliverable?.id ?? null;
  const deliverableStatus = row.deliverable?.status ?? null;

  const release = useAction(adminReleaseSinglePayoutAction, {
    onSuccess: () => {
      toast.success(`Released payout to ${row.creatorName}`);
      setFlash(true);
      setTimeout(() => setFlash(false), 1600);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payout"),
  });
  const approve = useAction(adminApproveDeliverableAction, {
    onSuccess: () => toast.success(`Approved ${row.creatorName}'s deliverable`),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to approve deliverable"),
  });
  const unapprove = useAction(adminUnapproveDeliverableAction, {
    onSuccess: () =>
      toast.success(`Reverted ${row.creatorName}'s deliverable to pending`),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to un-approve deliverable"),
  });
  const editBrief = useOptimisticAction(adminEditDeliverableBriefAction, {
    currentState: { brief: row.brief },
    updateFn: (_state, input) => ({ brief: input.description }),
    onSuccess: () => toast.success("Deliverable brief updated"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update brief"),
  });
  const retrySelfBilled = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => toast.success("Self-billed invoice issued"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });

  const optimisticStatus = deriveOptimisticStatus(deliverableStatus, {
    approving: approve.isPending || bulkApproving,
    reverting: unapprove.isPending,
  });
  const optimisticRow: SettlementRow = {
    ...row,
    brief: editBrief.optimisticState.brief,
    deliverable:
      row.deliverable && optimisticStatus
        ? { ...row.deliverable, status: optimisticStatus }
        : row.deliverable,
  };

  const active = campaignStatus === "active";
  const approved = optimisticStatus === "approved";
  const eligible = row.eligible;
  const releasing = release.isPending;
  const rowPending =
    releasing ||
    bulkApproving ||
    approve.isPending ||
    unapprove.isPending ||
    retrySelfBilled.isPending;
  const canEditBrief = active && row.deliverable && !approved;
  const amountLabel = formatCurrency(row.amountCents, currency);
  const rowAction = releasing ? null : deriveRowAction(optimisticRow, active);
  const sameCurrency =
    row.creatorCurrency.toUpperCase() === currency.toUpperCase();
  const transferAmount = row.payout?.transferAmount ?? null;
  const transferCurrency = row.payout?.transferCurrency ?? null;

  return (
    <motion.li variants={rowVariants} className="relative overflow-hidden">
      <AnimatePresence>
        {flash && (
          <motion.div
            className="pointer-events-none absolute inset-0 bg-success/15"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.4, ease: "easeOut" }}
          />
        )}
      </AnimatePresence>

      <div className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/30">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onCheck(value === true)}
          disabled={!interactive}
          aria-label={`Select ${row.creatorName}`}
          className="mt-0.5 shrink-0"
        />
        <div className="w-40 min-w-0">
          <Link
            href={`/admin/creators/${row.creatorOrganizationId}`}
            className="block truncate text-sm font-medium underline-offset-4 hover:underline"
          >
            {row.creatorName}
          </Link>
          <p className="truncate text-xs text-muted-foreground">
            {row.payoutMode === "auto" ? "Auto payout" : "Manual payout"}
          </p>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <p className="truncate text-sm">{optimisticRow.brief}</p>
          {canEditBrief && deliverableId && (
            <InlineEditPopover
              title="Edit deliverable brief"
              ariaLabel={`Edit ${row.creatorName}'s deliverable brief`}
              value={optimisticRow.brief}
              multiline
              onSave={(description) =>
                editBrief.execute({ deliverableId, description })
              }
            />
          )}
        </div>
        <div className="w-56 min-w-0">
          {deliverableId ? (
            <TrackedLink
              deliverableId={deliverableId}
              creatorName={row.creatorName}
              link={row.trackedLink}
            />
          ) : (
            <span className="text-xs text-muted-foreground">–</span>
          )}
        </div>
        <div className="flex w-56 justify-center">
          <Pipeline
            row={optimisticRow}
            campaignStatus={campaignStatus}
            releasing={releasing}
            eligible={eligible}
          />
        </div>
        <div className="w-28 text-right">
          <p className="font-mono text-sm tabular-nums">{amountLabel}</p>
          {!sameCurrency && (
            <p
              className="truncate font-mono text-xs tabular-nums text-muted-foreground"
              data-testid="creator-receives"
            >
              {transferAmount !== null && transferCurrency !== null
                ? formatCurrency(transferAmount, transferCurrency)
                : row.estimatedCents !== null
                  ? `≈ ${formatCurrency(row.estimatedCents, row.creatorCurrency)}`
                  : "–"}
            </p>
          )}
        </div>
        <div className="-my-1.5 flex w-8 justify-end">
          <RowActionMenu
            action={rowAction}
            creatorName={row.creatorName}
            amountLabel={amountLabel}
            rowPending={rowPending}
            onRetry={(payoutId) => retrySelfBilled.execute({ payoutId })}
            onApprove={(deliverableId) => approve.execute({ deliverableId })}
            onRelease={(payoutId) => release.execute({ payoutId })}
            onUndo={(deliverableId) => unapprove.execute({ deliverableId })}
          />
        </div>
      </div>
    </motion.li>
  );
}

function RowActionMenu({
  action,
  creatorName,
  amountLabel,
  rowPending,
  onRetry,
  onApprove,
  onRelease,
  onUndo,
}: {
  action: RowAction | null;
  creatorName: string;
  amountLabel: string;
  rowPending: boolean;
  onRetry: (payoutId: string) => void;
  onApprove: (deliverableId: string) => void;
  onRelease: (payoutId: string) => void;
  onUndo: (deliverableId: string) => void;
}) {
  const [confirming, setConfirming] = useState<"approve" | "release" | null>(
    null,
  );

  if (!action) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={rowPending}
            aria-label={`Actions for ${creatorName}`}
          >
            <EllipsisVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {action.kind === "retry" && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => onRetry(action.payoutId)}
            >
              <RotateCcw />
              Retry self-billed invoice
            </DropdownMenuItem>
          )}
          {action.kind === "approve" && (
            <DropdownMenuItem onSelect={() => setConfirming("approve")}>
              <Check />
              Approve deliverable
            </DropdownMenuItem>
          )}
          {action.kind === "release" && (
            <DropdownMenuItem onSelect={() => setConfirming("release")}>
              <Send />
              Release payout
            </DropdownMenuItem>
          )}
          {action.kind === "undo" && (
            <DropdownMenuItem onSelect={() => onUndo(action.deliverableId)}>
              <Undo2 />
              Undo approval
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {action.kind === "approve" && (
        <ConfirmDialog
          open={confirming === "approve"}
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={
            action.autoRelease
              ? `Release ${creatorName}'s payout now?`
              : `Sign off ${creatorName}'s deliverable?`
          }
          description={
            action.autoRelease
              ? `The invoice is paid and ${creatorName} is on auto-payout, so approving transfers the payout immediately. This can't be undone once the transfer fires.`
              : "You can undo this until the payout transfer fires."
          }
          confirmLabel={action.autoRelease ? "Approve & release" : "Approve"}
          onConfirm={() => onApprove(action.deliverableId)}
          isPending={rowPending}
        />
      )}
      {action.kind === "release" && (
        <ConfirmDialog
          open={confirming === "release"}
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={`Release ${creatorName}'s payout?`}
          description={`This transfers ${amountLabel} to ${creatorName} via Stripe. This action cannot be undone.`}
          confirmLabel="Release now"
          onConfirm={() => onRelease(action.payoutId)}
          isPending={rowPending}
        />
      )}
    </>
  );
}
