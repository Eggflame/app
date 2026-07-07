"use client";

import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Pencil,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignStatus } from "@/features/campaigns/status";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { DeliverableStatus } from "@/features/deliverables/status";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deriveRowAction, type RowAction } from "./derive-row-action";
import { Pipeline } from "./pipeline";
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
  bulkApproved,
  currency,
  campaignStatus,
  interactive,
  checked,
  onCheck,
  expanded,
  onToggleExpand,
}: {
  row: SettlementRow;
  bulkApproved: boolean;
  currency: string;
  campaignStatus: CampaignStatus;
  interactive: boolean;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  expanded: boolean;
  onToggleExpand: () => void;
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
  const approve = useOptimisticAction(adminApproveDeliverableAction, {
    currentState: { status: deliverableStatus },
    updateFn: () => ({ status: DeliverableStatus.approved }),
    onSuccess: () => toast.success(`Approved ${row.creatorName}'s deliverable`),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to approve deliverable"),
  });
  const unapprove = useOptimisticAction(adminUnapproveDeliverableAction, {
    currentState: { status: deliverableStatus },
    updateFn: () => ({ status: DeliverableStatus.pending }),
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

  const optimisticStatus = approve.isPending
    ? approve.optimisticState.status
    : unapprove.isPending
      ? unapprove.optimisticState.status
      : bulkApproved && deliverableStatus
        ? DeliverableStatus.approved
        : deliverableStatus;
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
    bulkApproved ||
    approve.isPending ||
    unapprove.isPending ||
    retrySelfBilled.isPending;
  const canEditBrief = active && row.deliverable && !approved;
  const amountLabel = formatCurrency(row.amountCents, currency);
  const rowAction = releasing ? null : deriveRowAction(optimisticRow, active);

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

      <div className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onCheck(value === true)}
          disabled={!interactive}
          aria-label={`Select ${row.creatorName}`}
          className="shrink-0"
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
            <EditBriefPopover
              creatorName={row.creatorName}
              brief={optimisticRow.brief}
              onSave={(description) =>
                editBrief.execute({ deliverableId, description })
              }
            />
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
        <p className="w-28 text-right font-mono text-sm tabular-nums">
          {amountLabel}
        </p>
        <div className="flex w-24 justify-end">
          <RowActionSlot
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
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${row.creatorName}`}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ChevronDown
            className={cn(
              "size-4 transition-transform duration-200",
              expanded && "rotate-180",
            )}
          />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <ExpandedDetails row={row} currency={currency} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function RowActionSlot({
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
  if (!action) return null;

  switch (action.kind) {
    case "retry":
      return (
        <Button
          size="sm"
          variant="outline"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={rowPending}
          onClick={() => onRetry(action.payoutId)}
        >
          <RotateCcw className="size-3.5" />
          Retry
        </Button>
      );
    case "approve":
      return (
        <ConfirmDialog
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
          trigger={
            <Button size="sm" variant="outline" disabled={rowPending}>
              <Check className="size-3.5" />
              Approve
            </Button>
          }
        />
      );
    case "release":
      return (
        <ConfirmDialog
          title={`Release ${creatorName}'s payout?`}
          description={`This transfers ${amountLabel} to ${creatorName} via Stripe. This action cannot be undone.`}
          confirmLabel="Release now"
          onConfirm={() => onRelease(action.payoutId)}
          isPending={rowPending}
          trigger={
            <Button size="sm" variant="outline" disabled={rowPending}>
              Release
            </Button>
          }
        />
      );
    case "undo":
      return (
        <Button
          variant="outline"
          size="sm"
          disabled={rowPending}
          onClick={() => onUndo(action.deliverableId)}
        >
          <Undo2 className="size-3.5" />
          Undo
        </Button>
      );
  }
}

function ExpandedDetails({
  row,
  currency,
}: {
  row: SettlementRow;
  currency: string;
}) {
  const transfer = row.payout?.transferId
    ? {
        id: row.payout.transferId,
        url: row.payout.transferUrl,
        amount: row.payout.transferAmount,
        currency: row.payout.transferCurrency,
      }
    : null;
  const sameCurrency =
    row.creatorCurrency.toUpperCase() === currency.toUpperCase();

  return (
    <div className="border-t bg-muted/10 px-4 py-4">
      <div className="grid gap-6 sm:grid-cols-4">
        <Meta label="Payout mode">
          {row.payoutMode === "auto" ? "Automatic" : "Manual"}
        </Meta>
        {!sameCurrency && (
          <Meta label="Creator receives">
            {transfer?.amount && transfer.currency ? (
              <span className="font-mono tabular-nums">
                {formatCurrency(transfer.amount, transfer.currency)}
              </span>
            ) : row.estimatedCents !== null ? (
              <span className="font-mono tabular-nums">
                ≈ {formatCurrency(row.estimatedCents, row.creatorCurrency)}
              </span>
            ) : (
              <span className="text-muted-foreground">–</span>
            )}
            {transfer?.amount && row.amountCents > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                1 {currency} = {(transfer.amount / row.amountCents).toFixed(4)}{" "}
                {transfer.currency}
              </p>
            )}
          </Meta>
        )}
        <Meta label="Transfer">
          {transfer ? (
            transfer.url ? (
              <a
                href={transfer.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-mono text-xs underline-offset-4 hover:underline"
              >
                {transfer.id}
                <ArrowUpRight className="size-3" />
              </a>
            ) : (
              <span className="font-mono text-xs">{transfer.id}</span>
            )
          ) : (
            <span className="text-muted-foreground">Not released</span>
          )}
        </Meta>
        <Meta label="Self-billed invoice">
          {row.payout?.selfBilling === "issued" && row.payout.selfBilledUrl ? (
            <a
              href={row.payout.selfBilledUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 underline-offset-4 hover:underline"
            >
              {row.payout.selfBilledNumber ?? "View invoice"}
              <ArrowUpRight className="size-3" />
            </a>
          ) : row.payout?.selfBilling === "failed" ? (
            <span className="text-destructive">Failed</span>
          ) : (
            <span className="text-muted-foreground">Issues after release</span>
          )}
        </Meta>
      </div>
    </div>
  );
}

function Meta({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-1 text-sm">{children}</div>
    </div>
  );
}

function EditBriefPopover({
  creatorName,
  brief,
  onSave,
}: {
  creatorName: string;
  brief: string;
  onSave: (description: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(brief);

  const save = () => {
    if (value.trim() === "") return;
    onSave(value);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setValue(brief);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Edit ${creatorName}'s deliverable brief`}
          className="shrink-0 text-muted-foreground/60 hover:text-foreground"
        >
          <Pencil className="size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2" align="start">
        <p className="text-xs font-medium text-muted-foreground">
          Edit deliverable brief
        </p>
        <Textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          rows={3}
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button size="sm" disabled={value.trim() === ""} onClick={save}>
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
