"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CopyButton } from "@/components/shared/copy-button";
import { MoneyCell } from "@/components/shared/money-cell";
import { Button } from "@/components/ui/button";
import type { CampaignStatus } from "@/features/campaigns/status";
import { ClicksCount } from "@/features/deliverables/components/clicks-count";
import { cn } from "@/lib/utils";
import { deriveOptimisticStatus, willAutoRelease } from "./derive-row-action";
import { deliverableStatusPhrase, statusToneClass } from "./row-status";
import { useSettlementActions } from "./settlement-actions-provider";
import {
  type SelectionGate,
  selectColumn,
  TitleCell,
} from "./settlement-table";
import type { SettlementRow } from "./types";

export function approvalGate(
  row: SettlementRow,
  campaignStatus: CampaignStatus,
): SelectionGate {
  if (campaignStatus !== "active") {
    return { eligible: false, reason: "Campaign is no longer active" };
  }
  if (!row.deliverable)
    return { eligible: false, reason: "No deliverable yet" };
  if (row.deliverable.status === "approved") {
    return { eligible: false, reason: "Already approved" };
  }
  return { eligible: true };
}

/** Awaiting sign-off first, then approved, then rows without a deliverable. */
export function signOffRank(row: SettlementRow) {
  if (!row.deliverable) return 2;
  return row.deliverable.status === "approved" ? 1 : 0;
}

function useOptimisticRow(row: SettlementRow): SettlementRow {
  const { approvingIds, revertingIds } = useSettlementActions();
  const id = row.deliverable?.id;
  const status = deriveOptimisticStatus(row.deliverable?.status ?? null, {
    approving: id != null && approvingIds.has(id),
    reverting: id != null && revertingIds.has(id),
  });
  return {
    ...row,
    deliverable:
      row.deliverable && status
        ? { ...row.deliverable, status }
        : row.deliverable,
  };
}

export function createDeliverableColumns({
  campaignStatus,
  currency,
  selectable,
}: {
  campaignStatus: CampaignStatus;
  currency: string;
  selectable: boolean;
}): ColumnDef<SettlementRow>[] {
  return [
    ...(selectable
      ? [
          selectColumn({
            gate: (row) => approvalGate(row, campaignStatus),
            allLabel: "Select all deliverables awaiting sign-off",
            rowLabel: "Select deliverable",
          }),
        ]
      : []),
    {
      id: "deliverable",
      accessorFn: (row) => row.brief,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Deliverable" />
      ),
      cell: ({ row }) => (
        <TitleCell
          title={row.original.brief}
          subtitle={row.original.creatorName}
          subtitleHref={`/admin/creators/${row.original.creatorOrganizationId}`}
        />
      ),
      enableHiding: false,
    },
    {
      id: "link",
      accessorFn: (row) => row.trackedLink?.shortUrl ?? "",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Link" />
      ),
      cell: ({ row }) => <LinkCell row={row.original} />,
      enableSorting: false,
      size: 220,
    },
    {
      id: "amount",
      accessorFn: (row) => row.amountCents,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Amount" align="right" />
      ),
      cell: ({ row }) => (
        <MoneyCell amountCents={row.original.amountCents} currency={currency} />
      ),
      size: 104,
    },
    {
      id: "deliverableStatus",
      accessorFn: (row) => deliverableStatusPhrase(row).label,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" align="right" />
      ),
      cell: ({ row }) => <StatusCell row={row.original} />,
      sortingFn: (a, b) => signOffRank(a.original) - signOffRank(b.original),
      size: 116,
    },
    ...(campaignStatus === "active"
      ? [
          {
            id: "actions",
            cell: ({ row }) => <RowActions row={row.original} />,
            enableSorting: false,
            enableHiding: false,
            size: 100,
          } satisfies ColumnDef<SettlementRow>,
        ]
      : []),
  ];
}

function LinkCell({ row }: { row: SettlementRow }) {
  if (!row.trackedLink) {
    return <span className="text-xs text-muted-foreground">not tracked</span>;
  }
  const { shortUrl } = row.trackedLink;
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <span className="flex min-w-0 max-w-full items-center gap-1">
        <span className="truncate font-mono text-xs">
          {shortUrl.replace(/^https?:\/\//, "")}
        </span>
        <CopyButton text={shortUrl} label="Copy short link" className="-my-1" />
      </span>
      {row.clicks.tracked && <ClicksCount clicks={row.clicks} />}
    </div>
  );
}

function StatusCell({ row }: { row: SettlementRow }) {
  const phrase = deliverableStatusPhrase(useOptimisticRow(row));
  return (
    <p
      className={cn(
        "text-right text-xs leading-tight",
        statusToneClass(phrase.tone),
      )}
    >
      {phrase.label}
    </p>
  );
}

function RowActions({ row }: { row: SettlementRow }) {
  const optimistic = useOptimisticRow(row);
  const showApprove = optimistic.deliverable?.status === "pending";
  if (!showApprove || !row.deliverable) return null;
  return (
    <div className="flex items-center justify-end">
      <ApproveButton row={row} deliverableId={row.deliverable.id} />
    </div>
  );
}

function ApproveButton({
  row,
  deliverableId,
}: {
  row: SettlementRow;
  deliverableId: string;
}) {
  const { approveOne, approvingIds } = useSettlementActions();
  const [confirmingApprove, setConfirmingApprove] = useState(false);
  const pending = approvingIds.has(deliverableId);
  const runApprove = () =>
    approveOne({ deliverableId, creatorName: row.creatorName });

  return (
    <>
      <Button
        variant="outline"
        size="xs"
        disabled={pending}
        onClick={() =>
          willAutoRelease(row) ? setConfirmingApprove(true) : runApprove()
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : <Check />}
        Approve
      </Button>
      {confirmingApprove && (
        <ConfirmDialog
          open
          onOpenChange={setConfirmingApprove}
          title={`Release ${row.creatorName}'s payout now?`}
          description={`The invoice is paid and ${row.creatorName} is on auto-payout, so approving transfers the payout immediately. This can't be undone once the transfer fires.`}
          confirmLabel="Approve & release"
          onConfirm={() => {
            runApprove();
            setConfirmingApprove(false);
          }}
        />
      )}
    </>
  );
}
