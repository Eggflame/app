"use client";

import { Check, Link2, Loader2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CopyButton } from "@/components/shared/copy-button";
import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { CampaignStatus } from "@/features/campaigns/status";
import { adminCreateTrackedLinkAction } from "@/features/deliverables/actions";
import { ClicksCount } from "@/features/deliverables/components/clicks-count";
import { UTC_DATE_FORMAT_OPTIONS } from "@/features/deliverables/deadline";
import type { TrackedLinkSummary } from "@/features/deliverables/tracked-link";
import type { ColumnDef } from "@/lib/table-features";
import { cn } from "@/lib/utils";
import { deriveOptimisticStatus, willAutoRelease } from "./derive-row-action";
import { deliverableStatusPhrase, statusToneClass } from "./row-status";
import { SectionLabel } from "./section-label";
import { useSettlementActions } from "./settlement-actions-provider";
import { type SelectionGate, selectColumn } from "./settlement-table";
import { firstValidationMessage, validateDestination } from "./tracked-link";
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

export function createHeldSignOffRank() {
  const ranks = new Map<string, number>();
  let heldFor = "";
  return {
    sync(sorting: unknown) {
      const next = JSON.stringify(sorting);
      if (next !== heldFor) ranks.clear();
      heldFor = next;
    },
    rank(row: SettlementRow) {
      const held = ranks.get(row.lineItemId) ?? signOffRank(row);
      ranks.set(row.lineItemId, held);
      return held;
    },
  };
}

function useOptimisticRow(row: SettlementRow): SettlementRow {
  const { approvingIds } = useSettlementActions();
  const id = row.deliverable?.id;
  const status = deriveOptimisticStatus(row.deliverable?.status ?? null, {
    approving: id != null && approvingIds.has(id),
    reverting: false,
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
  locked,
  rankOf = signOffRank,
}: {
  campaignStatus: CampaignStatus;
  currency: string;
  selectable: boolean;
  locked: boolean;
  rankOf?: (row: SettlementRow) => number;
}): ColumnDef<SettlementRow>[] {
  return [
    ...(selectable
      ? [
          {
            ...selectColumn({
              gate: (row) => approvalGate(row, campaignStatus),
              allLabel: "Select all deliverables awaiting sign-off",
              rowLabel: (row) =>
                `Select ${[row.creatorName, row.brief.trim()].filter(Boolean).join(": ")}`,
            }),
            meta: { hideOnMobile: true },
          },
        ]
      : []),
    {
      id: "creator",
      accessorFn: (row) => `${row.creatorName} ${row.brief}`,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Creator" />
      ),
      cell: ({ row }) => (
        <IdentityCell
          primary={row.original.creatorName}
          secondary={row.original.brief}
        />
      ),
      enableHiding: false,
      minSize: 170,
    },
    {
      id: "deadline",
      accessorFn: (row) => row.deliverable?.deadline?.getTime() ?? null,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Deadline" />
      ),
      cell: ({ row }) => {
        const deadline = row.original.deliverable?.deadline ?? null;
        const overdue = row.original.deliverable?.overdue ?? false;
        return (
          <div className="flex flex-col items-start gap-1 whitespace-nowrap">
            <DateCell date={deadline} options={UTC_DATE_FORMAT_OPTIONS} />
            {overdue && <StatusBadge status="overdue" />}
          </div>
        );
      },
      sortUndefined: "last",
      size: 116,
      meta: { hideOnMobile: true },
    },
    {
      id: "link",
      accessorFn: (row) => row.trackedLink?.shortUrl ?? "",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Link" />
      ),
      cell: ({ row }) => <LinkCell row={row.original} locked={locked} />,
      enableSorting: false,
      size: 104,
      meta: { hideOnMobile: true },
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
      size: 116,
      meta: { mobileSize: 112 },
    },
    {
      id: "deliverableStatus",
      accessorFn: (row) => deliverableStatusPhrase(row).label,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" align="right" />
      ),
      cell: ({ row }) => (
        <StatusOrApproveCell
          row={row.original}
          canApprove={campaignStatus === "active" && !locked}
        />
      ),
      sortFn: (a, b) => rankOf(a.original) - rankOf(b.original),
      size: 116,
      meta: { mobileSize: 108 },
    },
  ];
}

function LinkCell({ row, locked }: { row: SettlementRow; locked: boolean }) {
  const [minted, setMinted] = useState<TrackedLinkSummary | null>(null);
  const link = row.trackedLink ?? minted;

  if (link) {
    return (
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="flex min-w-0 max-w-full items-center gap-1">
          <span title={link.shortUrl} className="truncate font-mono text-xs">
            {link.slug}
          </span>
          <CopyButton
            text={link.shortUrl}
            label="Copy short link"
            className="-my-1"
          />
        </span>
        {row.clicks.tracked && <ClicksCount clicks={row.clicks} />}
      </div>
    );
  }

  if (!row.deliverable || locked) return null;

  return (
    <AddLinkCell
      deliverableId={row.deliverable.id}
      creatorName={row.creatorName}
      onMinted={setMinted}
    />
  );
}

function AddLinkCell({
  deliverableId,
  creatorName,
  onMinted,
}: {
  deliverableId: string;
  creatorName: string;
  onMinted: (link: TrackedLinkSummary) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);

  const create = useAction(adminCreateTrackedLinkAction, {
    onSuccess: ({ data }) => {
      if (data) onMinted(data);
    },
    onError: ({ error }) => {
      const message = firstValidationMessage(error.validationErrors);
      if (message) {
        setDraftError(message);
        return;
      }
      setOpen(false);
      toast.error(error.serverError ?? "Failed to add the link");
    },
  });

  const trimmed = draft.trim();

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft("");
          setDraftError(null);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="text-muted-foreground"
        >
          <Link2 className="size-3.5" />
          Add link
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 rounded-xl shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!trimmed) return;
            const message = validateDestination(trimmed);
            if (message) {
              setDraftError(message);
              return;
            }
            create.execute({ deliverableId, destinationUrl: trimmed });
          }}
        >
          <SectionLabel>Add short link</SectionLabel>
          <Input
            autoFocus
            type="text"
            inputMode="url"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setDraftError(null);
            }}
            disabled={create.isPending}
            placeholder="Destination URL"
            aria-label={`Short link destination for ${creatorName}`}
            aria-invalid={draftError !== null}
          />
          {draftError && (
            <FieldError className="-mt-1 text-xs">{draftError}</FieldError>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={create.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={trimmed === "" || create.isPending}
            >
              {create.isPending && <Loader2 className="animate-spin" />}
              Add link
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function StatusOrApproveCell({
  row,
  canApprove,
}: {
  row: SettlementRow;
  canApprove: boolean;
}) {
  const optimistic = useOptimisticRow(row);
  if (
    canApprove &&
    row.deliverable &&
    optimistic.deliverable?.status === "pending"
  ) {
    return (
      <div className="flex items-center justify-end">
        <ApproveButton row={row} deliverableId={row.deliverable.id} />
      </div>
    );
  }
  const phrase = deliverableStatusPhrase(optimistic);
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
