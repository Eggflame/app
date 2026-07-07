"use client";

import { X } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { useAction, useOptimisticAction } from "next-safe-action/hooks";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
import { Checkbox } from "@/components/ui/checkbox";
import type { CampaignStatus } from "@/features/campaigns/status";
import { adminBulkApproveDeliverablesAction } from "@/features/deliverables/actions";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  approveDeliverablesConfirm,
  type BulkConfirmCopy,
  releasePayoutsConfirm,
} from "./bulk-confirms";
import {
  approveDeliverableToasts,
  releasePayoutToasts,
} from "./bulk-settlement-toasts";
import { CreatorRow } from "./creator-row";
import { SectionLabel } from "./section-label";
import type { SettlementRow } from "./types";

interface SettlementTableProps {
  rows: SettlementRow[];
  subtotal: number;
  campaignStatus: CampaignStatus;
  currency: string;
}

type ApprovableRow = SettlementRow & {
  deliverable: NonNullable<SettlementRow["deliverable"]>;
};
type ReleasableRow = SettlementRow & {
  payout: NonNullable<SettlementRow["payout"]>;
};

type BulkConfirm = BulkConfirmCopy & { execute: () => void };

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};

export function SettlementTable({
  rows,
  subtotal,
  campaignStatus,
  currency,
}: SettlementTableProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<BulkConfirm | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const bulkApprove = useOptimisticAction(adminBulkApproveDeliverablesAction, {
    currentState: { approvedIds: [] as string[] },
    updateFn: (_state, input) => ({ approvedIds: input.deliverableIds }),
    ...approveDeliverableToasts,
  });
  const bulkApprovedIds = new Set(bulkApprove.optimisticState.approvedIds);
  const bulkRelease = useAction(
    adminBulkReleasePayoutsAction,
    releasePayoutToasts,
  );

  const interactive = campaignStatus === "active";
  const selectedRows = rows.filter((r) => selected.has(r.lineItemId));
  const approvable = selectedRows.filter(
    (r): r is ApprovableRow =>
      r.deliverable != null && r.deliverable.status !== "approved",
  );
  const releasable = selectedRows.filter(
    (r): r is ReleasableRow => r.eligible && r.payout != null,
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

  const confirmBulkApprove = () => {
    const targets = approvable;
    setConfirm({
      ...approveDeliverablesConfirm(
        targets.length,
        targets.some((r) => r.payoutMode === "auto" && r.invoicePaid),
      ),
      execute: () =>
        bulkApprove.execute({
          deliverableIds: targets.map((r) => r.deliverable.id),
        }),
    });
    setConfirmOpen(true);
  };
  const confirmBulkRelease = () => {
    const targets = releasable;
    setConfirm({
      ...releasePayoutsConfirm(
        targets.length,
        formatCurrency(releasableSum, currency),
        targets.map((r) => r.creatorName),
      ),
      execute: () =>
        bulkRelease.execute({ payoutIds: targets.map((r) => r.payout.id) }),
    });
    setConfirmOpen(true);
  };

  return (
    <MotionConfig reducedMotion="user">
      <section className={cn(campaignStatus === "cancelled" && "opacity-70")}>
        <div className="flex items-center justify-between gap-3">
          <SectionLabel>Settlement</SectionLabel>
          <span className="text-xs tabular-nums text-muted-foreground">
            {rows.length} line item{rows.length === 1 ? "" : "s"} ·{" "}
            {formatCurrency(subtotal, currency)}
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
            <span className="w-56 text-center">STATUS</span>
            <span className="w-28 text-right">PAYOUT</span>
            <span className="w-24 text-right">ACTIONS</span>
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
                bulkApproved={
                  row.deliverable != null &&
                  bulkApprovedIds.has(row.deliverable.id)
                }
                currency={currency}
                campaignStatus={campaignStatus}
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
            {approvable.length === 0 && releasable.length === 0 && (
              <span className="px-1 text-xs text-muted-foreground">
                Nothing to approve or release in this selection
              </span>
            )}
            {approvable.length > 0 && (
              <ActionBarItem
                disabled={bulkApprove.isPending}
                onSelect={(event) => {
                  event.preventDefault();
                  confirmBulkApprove();
                }}
              >
                Approve {approvable.length} deliverable
                {approvable.length === 1 ? "" : "s"}
              </ActionBarItem>
            )}
            {releasable.length > 0 && (
              <ActionBarItem
                variant="default"
                disabled={bulkRelease.isPending}
                onSelect={(event) => {
                  event.preventDefault();
                  confirmBulkRelease();
                }}
              >
                Release {releasable.length} payout
                {releasable.length === 1 ? "" : "s"} ·{" "}
                {formatCurrency(releasableSum, currency)}
              </ActionBarItem>
            )}
          </ActionBarGroup>
        </ActionBar>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={(open) => {
            if (!open) setConfirmOpen(false);
          }}
          title={confirm?.title ?? ""}
          description={confirm?.description ?? ""}
          confirmLabel={confirm?.confirmLabel}
          onConfirm={() => {
            confirm?.execute();
            clearSelection();
          }}
        />
      </section>
    </MotionConfig>
  );
}
