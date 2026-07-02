"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  Loader2,
  Pencil,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import {
  adminBulkReleasePayoutsAction,
  adminReleaseSinglePayoutAction,
} from "@/features/payouts/actions";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./section-label";
import type { SettlementRow } from "./types";

interface SettlementTableProps {
  rows: SettlementRow[];
  campaignStatus: string;
  currency: string;
  invoiceStatus: string | null;
}

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};

const rowVariants = {
  hidden: { opacity: 0, y: 4 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: "easeOut" as const },
  },
};

function isRowEligible(row: SettlementRow, invoiceStatus: string | null) {
  if (!row.payout) return false;
  return releasablePayoutGate({
    payout: { stripeTransferId: row.payout.transferId },
    invoice: invoiceStatus ? { stripeInvoiceStatus: invoiceStatus } : null,
    deliverable: row.deliverable,
    lineItem: { amount: row.amountCents },
  }).eligible;
}

export function SettlementTable({
  rows,
  campaignStatus,
  currency,
  invoiceStatus,
}: SettlementTableProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { refresh, isRefreshing } = useRefreshTransition();
  const [bulkApproving, setBulkApproving] = useState(false);

  const approveDeliverable = useAction(adminApproveDeliverableAction);
  const bulkRelease = useAction(adminBulkReleasePayoutsAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.failed.length > 0) {
        toast.warning(
          `Released ${data.succeeded} of ${data.attempted} · ${data.failed.length} failed`,
        );
      } else {
        toast.success(
          `Released ${data.succeeded} payout${data.succeeded === 1 ? "" : "s"}`,
        );
      }
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payouts"),
  });

  const interactive = campaignStatus === "active";
  const total = rows.reduce((sum, r) => sum + r.amountCents, 0);
  const selectedRows = rows.filter((r) => selected.has(r.lineItemId));
  const approvable = selectedRows.filter(
    (r) => r.deliverable && r.deliverable.status !== "approved",
  );
  const releasable = selectedRows.filter((r) =>
    isRowEligible(r, invoiceStatus),
  );
  const releasableSum = releasable.reduce((sum, r) => sum + r.amountCents, 0);
  const allSelected = rows.length > 0 && selected.size === rows.length;

  const toggle = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const clearSelection = () => setSelected(new Set());

  const approveMany = async (deliverableIds: string[]) => {
    setBulkApproving(true);
    let ok = 0;
    let failed = 0;
    for (const deliverableId of deliverableIds) {
      const res = await approveDeliverable.executeAsync({ deliverableId });
      if (res?.serverError || res?.validationErrors) failed++;
      else ok++;
    }
    setBulkApproving(false);
    if (failed === 0) {
      toast.success(`Approved ${ok} deliverable${ok === 1 ? "" : "s"}`);
    } else {
      toast.warning(`Approved ${ok}, ${failed} failed`);
    }
    refresh();
  };

  return (
    <MotionConfig reducedMotion="user">
      <section className={cn(campaignStatus === "cancelled" && "opacity-70")}>
        <div className="flex items-center justify-between gap-3">
          <SectionLabel>Settlement</SectionLabel>
          <span className="text-xs tabular-nums text-muted-foreground">
            {rows.length} line item{rows.length === 1 ? "" : "s"} ·{" "}
            {formatCurrency(total, currency)}
          </span>
        </div>

        <div className="mt-3 overflow-hidden rounded-lg border">
          <div className="flex items-center gap-3 border-b px-4 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
            <Checkbox
              checked={allSelected}
              onCheckedChange={(value) =>
                setSelected(
                  value === true
                    ? new Set(rows.map((r) => r.lineItemId))
                    : new Set(),
                )
              }
              disabled={!interactive}
              aria-label="Select all line items"
              className="shrink-0"
            />
            <span className="w-40">CREATOR</span>
            <span className="min-w-0 flex-1">DELIVERABLE</span>
            <span className="w-56">
              <span className="sr-only">Progress</span>
            </span>
            <span className="w-28 text-right">PAYOUT</span>
            <span className="w-24">
              <span className="sr-only">Actions</span>
            </span>
            <span className="w-7" />
          </div>

          <motion.ul
            className="divide-y"
            variants={listVariants}
            initial="hidden"
            animate="show"
          >
            {rows.map((row) => (
              <CreatorRow
                key={row.lineItemId}
                row={row}
                currency={currency}
                campaignStatus={campaignStatus}
                invoiceStatus={invoiceStatus}
                interactive={interactive}
                checked={selected.has(row.lineItemId)}
                onCheck={(checked) => toggle(row.lineItemId, checked)}
                expanded={expandedId === row.lineItemId}
                onToggleExpand={() =>
                  setExpandedId((prev) =>
                    prev === row.lineItemId ? null : row.lineItemId,
                  )
                }
              />
            ))}
          </motion.ul>
        </div>

        <ActionBar
          open={selected.size > 0}
          onOpenChange={(open) => {
            if (!open) clearSelection();
          }}
        >
          <ActionBarSelection>
            {selected.size} selected
            <ActionBarSeparator />
            <ActionBarClose aria-label="Clear selection">
              <X />
            </ActionBarClose>
          </ActionBarSelection>
          <ActionBarGroup>
            {approvable.length > 0 && (
              <ActionBarItem
                disabled={bulkApproving || isRefreshing}
                onSelect={() => {
                  approveMany(
                    approvable
                      .map((r) => r.deliverable?.id)
                      .filter((id): id is string => Boolean(id)),
                  );
                  clearSelection();
                }}
              >
                Approve {approvable.length} deliverable
                {approvable.length === 1 ? "" : "s"}
              </ActionBarItem>
            )}
            {releasable.length > 0 && (
              <ActionBarItem
                variant="default"
                disabled={bulkRelease.isPending || isRefreshing}
                onSelect={() => {
                  bulkRelease.execute({
                    payoutIds: releasable
                      .map((r) => r.payout?.id)
                      .filter((id): id is string => Boolean(id)),
                  });
                  clearSelection();
                }}
              >
                Release {releasable.length} payout
                {releasable.length === 1 ? "" : "s"} ·{" "}
                {formatCurrency(releasableSum, currency)}
              </ActionBarItem>
            )}
          </ActionBarGroup>
        </ActionBar>
      </section>
    </MotionConfig>
  );
}

function CreatorRow({
  row,
  currency,
  campaignStatus,
  invoiceStatus,
  interactive,
  checked,
  onCheck,
  expanded,
  onToggleExpand,
}: {
  row: SettlementRow;
  currency: string;
  campaignStatus: string;
  invoiceStatus: string | null;
  interactive: boolean;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const { refresh, isRefreshing } = useRefreshTransition();
  const [flash, setFlash] = useState(false);

  const release = useAction(adminReleaseSinglePayoutAction, {
    onSuccess: () => {
      toast.success(`Released payout to ${row.creatorName}`);
      setFlash(true);
      setTimeout(() => setFlash(false), 1600);
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payout"),
  });
  const approve = useAction(adminApproveDeliverableAction, {
    onSuccess: () => {
      toast.success(`Approved ${row.creatorName}'s deliverable`);
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to approve deliverable"),
  });
  const unapprove = useAction(adminUnapproveDeliverableAction, {
    onSuccess: () => {
      toast.success(`Reverted ${row.creatorName}'s deliverable to pending`);
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to un-approve deliverable"),
  });
  const retrySelfBilled = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => {
      toast.success("Self-billed invoice issued");
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });

  const active = campaignStatus === "active";
  const approved = row.deliverable?.status === "approved";
  const released = Boolean(row.payout?.transferId);
  const eligible = isRowEligible(row, invoiceStatus);
  const releasing = release.isPending || (release.hasSucceeded && isRefreshing);
  const rowPending =
    releasing ||
    approve.isPending ||
    unapprove.isPending ||
    retrySelfBilled.isPending ||
    isRefreshing;
  const canEditBrief = active && row.deliverable && !approved;
  const amountLabel = formatCurrency(row.amountCents, currency);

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
          <p className="truncate text-sm font-medium">{row.creatorName}</p>
          <p className="truncate text-xs text-muted-foreground">
            {row.payoutMode === "auto" ? "Auto payout" : "Manual payout"}
          </p>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <p className="truncate text-sm">{row.brief}</p>
          {canEditBrief && row.deliverable && (
            <EditBriefPopover
              deliverableId={row.deliverable.id}
              creatorName={row.creatorName}
              brief={row.brief}
            />
          )}
        </div>
        <div className="flex w-56 justify-center">
          <Pipeline
            row={row}
            campaignStatus={campaignStatus}
            invoiceStatus={invoiceStatus}
            releasing={releasing}
            eligible={eligible}
          />
        </div>
        <p className="w-28 text-right font-mono text-sm tabular-nums">
          {amountLabel}
        </p>
        <div className="flex w-24 justify-end">
          {releasing ? null : row.payout?.selfBilling === "failed" ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={rowPending}
              onClick={() =>
                row.payout &&
                retrySelfBilled.execute({ payoutId: row.payout.id })
              }
            >
              <RotateCcw className="size-3.5" />
              Retry
            </Button>
          ) : !active || !row.deliverable ? null : !approved ? (
            <ConfirmDialog
              title={
                row.payoutMode === "auto" && invoiceStatus === "paid"
                  ? `Release ${row.creatorName}'s payout now?`
                  : `Sign off ${row.creatorName}'s deliverable?`
              }
              description={
                row.payoutMode === "auto" && invoiceStatus === "paid"
                  ? `The invoice is paid and ${row.creatorName} is on auto-payout, so approving transfers the payout immediately. This can't be undone once the transfer fires.`
                  : "You can undo this until the payout transfer fires."
              }
              confirmLabel={
                row.payoutMode === "auto" && invoiceStatus === "paid"
                  ? "Approve & release"
                  : "Approve"
              }
              onConfirm={() =>
                row.deliverable &&
                approve.execute({ deliverableId: row.deliverable.id })
              }
              isPending={rowPending}
              trigger={
                <Button size="sm" variant="ghost" disabled={rowPending}>
                  <Check className="size-3.5" />
                  Approve
                </Button>
              }
            />
          ) : eligible && row.payout ? (
            <ConfirmDialog
              title={`Release ${row.creatorName}'s payout?`}
              description={`This transfers ${amountLabel} to ${row.creatorName} via Stripe. This action cannot be undone.`}
              confirmLabel="Release now"
              onConfirm={() =>
                row.payout && release.execute({ payoutId: row.payout.id })
              }
              isPending={rowPending}
              trigger={
                <Button size="sm" variant="ghost" disabled={rowPending}>
                  Release
                </Button>
              }
            />
          ) : !released ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={rowPending}
              onClick={() =>
                row.deliverable &&
                unapprove.execute({ deliverableId: row.deliverable.id })
              }
            >
              <Undo2 className="size-3.5" />
              Undo
            </Button>
          ) : null}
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

type StageState = "done" | "current" | "pending" | "error" | "loading";

function Pipeline({
  row,
  campaignStatus,
  invoiceStatus,
  releasing,
  eligible,
}: {
  row: SettlementRow;
  campaignStatus: string;
  invoiceStatus: string | null;
  releasing: boolean;
  eligible: boolean;
}) {
  const campaignActive = campaignStatus === "active";
  const cancelled = campaignStatus === "cancelled";
  const approved = row.deliverable?.status === "approved";
  const released = Boolean(row.payout?.transferId);
  const selfBilling = row.payout?.selfBilling ?? "pending";

  const approveStage: StageState = approved
    ? "done"
    : campaignActive
      ? "current"
      : "pending";
  const releaseStage: StageState = releasing
    ? "loading"
    : released
      ? "done"
      : eligible
        ? "current"
        : "pending";
  const selfBillStage: StageState =
    selfBilling === "issued"
      ? "done"
      : selfBilling === "failed"
        ? "error"
        : "pending";

  return (
    <div className="relative flex">
      <span className="absolute inset-x-7 top-[9px] flex h-px" aria-hidden>
        <RailSegment done={Boolean(approved)} />
        <RailSegment done={released} />
      </span>
      <Stage
        state={approveStage}
        label="Approved"
        tip={
          approved
            ? "Deliverable approved"
            : campaignActive
              ? "Awaiting sign-off"
              : "Not approved"
        }
      />
      <Stage
        state={releaseStage}
        label="Released"
        tip={
          released
            ? "Payout released"
            : releasing
              ? "Transferring…"
              : cancelled
                ? "Payout removed when the campaign was cancelled"
                : !approved
                  ? "Releases after the deliverable is approved"
                  : invoiceStatus === "paid"
                    ? "Ready to release"
                    : "Releases once the brand invoice is paid"
        }
      />
      <Stage
        state={selfBillStage}
        label="Self-billed"
        tip={
          selfBilling === "issued"
            ? "Self-billed invoice issued"
            : selfBilling === "failed"
              ? "Self-billed invoice failed. Retry to reissue it."
              : "Issues automatically after release"
        }
      />
    </div>
  );
}

function RailSegment({ done }: { done: boolean }) {
  return (
    <span className="relative h-full flex-1 overflow-hidden bg-border">
      <motion.span
        className="absolute inset-0 origin-left bg-success/70"
        initial={false}
        animate={{ scaleX: done ? 1 : 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
      />
    </span>
  );
}

function Stage({
  state,
  label,
  tip,
}: {
  state: StageState;
  label: string;
  tip: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${tip}`}
          className="relative z-10 flex w-14 cursor-default flex-col items-center gap-1 outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="rounded-full bg-background">
            <span
              className={cn(
                "flex size-[18px] items-center justify-center rounded-full ring-1 transition-colors duration-300",
                state === "done" &&
                  "bg-success/15 text-success ring-success/40",
                (state === "current" || state === "loading") &&
                  "bg-primary/10 text-primary ring-primary/40",
                state === "pending" && "text-muted-foreground/50 ring-border",
                state === "error" &&
                  "bg-destructive/15 text-destructive ring-destructive/50",
              )}
            >
              {state === "done" ? (
                <DrawnCheck />
              ) : state === "loading" ? (
                <Loader2 className="size-3 animate-spin" />
              ) : state === "error" ? (
                <AlertTriangle className="size-2.5" />
              ) : (
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    state === "current" ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </span>
          </span>
          <span
            className={cn(
              "text-[10px] leading-none",
              state === "error" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {label}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

function DrawnCheck() {
  return (
    <svg
      viewBox="0 0 12 12"
      className="size-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <motion.path
        d="M2 6.5L4.8 9L10 3.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      />
    </svg>
  );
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
  deliverableId,
  creatorName,
  brief,
}: {
  deliverableId: string;
  creatorName: string;
  brief: string;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(brief);
  const { refresh, isRefreshing } = useRefreshTransition();

  const edit = useAction(adminEditDeliverableBriefAction, {
    onSuccess: () => {
      toast.success("Deliverable brief updated");
      setOpen(false);
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to update brief"),
  });
  const pending = edit.isPending || isRefreshing;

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
          <Button
            size="sm"
            disabled={pending || value.trim() === ""}
            onClick={() => edit.execute({ deliverableId, description: value })}
          >
            {pending && <Loader2 className="size-3.5 animate-spin" />}
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
