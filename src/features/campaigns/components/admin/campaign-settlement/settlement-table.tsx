"use client";

import { X } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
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
import { useRefreshTransition } from "@/hooks/use-refresh-transition";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CreatorRow } from "./creator-row";
import { SectionLabel } from "./section-label";
import type { SettlementRow } from "./types";

interface SettlementTableProps {
  rows: SettlementRow[];
  subtotal: number;
  campaignStatus: CampaignStatus;
  currency: string;
}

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
  const { refresh, isRefreshing } = useRefreshTransition();

  const bulkApprove = useAction(adminBulkApproveDeliverablesAction, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.failed.length > 0) {
        toast.warning(
          `Approved ${data.succeeded} of ${data.attempted} · ${data.failed.length} failed`,
        );
      } else {
        toast.success(
          `Approved ${data.succeeded} deliverable${data.succeeded === 1 ? "" : "s"}`,
        );
      }
      refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to approve deliverables"),
  });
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
  const selectedRows = rows.filter((r) => selected.has(r.lineItemId));
  const approvable = selectedRows.filter(
    (r) => r.deliverable && r.deliverable.status !== "approved",
  );
  const releasable = selectedRows.filter((r) => r.eligible);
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
                disabled={bulkApprove.isPending || isRefreshing}
                onSelect={() => {
                  bulkApprove.execute({
                    deliverableIds: approvable
                      .map((r) => r.deliverable?.id)
                      .filter((id): id is string => Boolean(id)),
                  });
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
