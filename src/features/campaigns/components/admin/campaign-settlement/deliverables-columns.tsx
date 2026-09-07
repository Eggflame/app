"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Check, Copy, MoreVertical, Undo2, User } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { MoneyCell } from "@/components/shared/money-cell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CampaignStatus } from "@/features/campaigns/status";
import { cn } from "@/lib/utils";
import { ClicksBadge } from "./clicks-badge";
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
      size: 120,
    },
    {
      id: "deliverableStatus",
      accessorFn: (row) => deliverableStatusPhrase(row).label,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" align="right" />
      ),
      cell: ({ row }) => <StatusCell row={row.original} />,
      sortingFn: (a, b) => signOffRank(a.original) - signOffRank(b.original),
      size: 160,
    },
    {
      id: "actions",
      cell: ({ row }) => (
        <DeliverableRowMenu
          row={row.original}
          campaignStatus={campaignStatus}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 48,
    },
  ];
}

function LinkCell({ row }: { row: SettlementRow }) {
  if (!row.trackedLink) {
    return <span className="text-xs text-muted-foreground">not tracked</span>;
  }
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0">
        <CopyLink shortUrl={row.trackedLink.shortUrl} />
      </span>
      {row.clicks.tracked && <ClicksBadge clicks={row.clicks} />}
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

function DeliverableRowMenu({
  row,
  campaignStatus,
}: {
  row: SettlementRow;
  campaignStatus: CampaignStatus;
}) {
  const { approveOne, undoApproval, approvingIds, revertingIds } =
    useSettlementActions();
  const [confirmingApprove, setConfirmingApprove] = useState(false);
  const optimistic = useOptimisticRow(row);

  const deliverable = row.deliverable;
  const active = campaignStatus === "active";
  const autoRelease = willAutoRelease(row);
  const trackedLink = row.trackedLink;
  const inFlight =
    deliverable != null &&
    (approvingIds.has(deliverable.id) || revertingIds.has(deliverable.id));

  const showApprove = active && optimistic.deliverable?.status === "pending";
  const showUndo =
    active &&
    optimistic.deliverable?.status === "approved" &&
    !row.payout?.transferId;

  const runApprove = () => {
    if (!deliverable) return;
    approveOne({ deliverableId: deliverable.id, creatorName: row.creatorName });
  };

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Row actions"
            className="text-muted-foreground"
            disabled={inFlight}
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {showApprove && (
            <DropdownMenuItem
              onSelect={() =>
                autoRelease ? setConfirmingApprove(true) : runApprove()
              }
            >
              <Check />
              Approve
            </DropdownMenuItem>
          )}
          {showUndo && deliverable && (
            <DropdownMenuItem
              onSelect={() =>
                undoApproval({
                  deliverableId: deliverable.id,
                  creatorName: row.creatorName,
                })
              }
            >
              <Undo2 />
              Undo approval
            </DropdownMenuItem>
          )}
          {(showApprove || showUndo) && <DropdownMenuSeparator />}
          {trackedLink && (
            <DropdownMenuItem
              onSelect={async () => {
                try {
                  await navigator.clipboard.writeText(trackedLink.shortUrl);
                  toast.success("Short link copied to clipboard");
                } catch {
                  toast.error("Failed to copy the short link");
                }
              }}
            >
              <Copy />
              Copy tracked link
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href={`/admin/creators/${row.creatorOrganizationId}`}>
              <User />
              View creator
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
    </div>
  );
}

function CopyLink({ shortUrl }: { shortUrl: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy short link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(shortUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
          toast.success("Short link copied to clipboard");
        } catch {
          toast.error("Failed to copy the short link");
        }
      }}
      className="flex max-w-full items-center gap-1.5 text-left font-mono text-xs"
    >
      <span className="truncate">{shortUrl.replace(/^https?:\/\//, "")}</span>
      {copied ? (
        <Check className="size-3 shrink-0 text-success" />
      ) : (
        <Copy className="size-3 shrink-0 text-muted-foreground" />
      )}
    </button>
  );
}
