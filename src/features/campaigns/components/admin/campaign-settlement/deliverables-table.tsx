"use client";

import { Check, Copy, Loader2, MoreVertical, Undo2, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CampaignStatus } from "@/features/campaigns/status";
import {
  adminApproveDeliverableAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions";
import { useBulkSettlement } from "./bulk-settlement-provider";
import { ClicksBadge } from "./clicks-badge";
import { deriveOptimisticStatus, willAutoRelease } from "./derive-row-action";
import { deliverableStatusPhrase, statusToneClass } from "./row-status";
import type { SettlementRow } from "./types";
import { withViewTransition } from "./view-transition";

const FILTERS = [
  { key: "all", label: "All", match: () => true },
  {
    key: "needs-review",
    label: "Needs review",
    match: (row: SettlementRow) =>
      row.deliverable != null && row.deliverable.status !== "approved",
  },
  {
    key: "approved",
    label: "Approved",
    match: (row: SettlementRow) => row.deliverable?.status === "approved",
  },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

function pendingFirst(row: SettlementRow) {
  return row.deliverable?.status === "approved" ? 1 : 0;
}

export function DeliverablesTable({
  rows,
  campaignId,
  campaignStatus,
}: {
  rows: SettlementRow[];
  campaignId: string;
  campaignStatus: CampaignStatus;
}) {
  const [filter, setFilter] = useState<FilterKey>("all");

  const active = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const visible = rows
    .filter(active.match)
    .sort((a, b) => pendingFirst(a) - pendingFirst(b));

  const pending = rows.filter(
    (
      row,
    ): row is SettlementRow & {
      deliverable: NonNullable<SettlementRow["deliverable"]>;
    } => row.deliverable != null && row.deliverable.status !== "approved",
  );

  return (
    <section>
      <div className="mb-2 flex items-center gap-1.5">
        {rows.length > 1 &&
          FILTERS.map((f) => {
            const count = rows.filter(f.match).length;
            if (count === 0 && filter !== f.key) return null;
            return (
              <Button
                key={f.key}
                type="button"
                variant={filter === f.key ? "secondary" : "outline"}
                size="sm"
                className="text-xs"
                onClick={() => withViewTransition(() => setFilter(f.key))}
              >
                {f.label} · {count}
              </Button>
            );
          })}
        {campaignStatus === "active" && pending.length > 0 && (
          <ApproveAllButton
            deliverableIds={pending.map((row) => row.deliverable.id)}
            autoRelease={pending.some(willAutoRelease)}
          />
        )}
      </div>
      <div className="overflow-hidden rounded-lg border">
        <div className="flex items-center gap-3 border-b px-4 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
          <span className="w-0 min-w-0 flex-[2]">DELIVERABLE</span>
          <span className="w-0 min-w-0 flex-[1.5]">LINK</span>
          <span className="w-40 shrink-0 text-right">STATUS</span>
          <span className="w-8 shrink-0" />
        </div>
        {visible.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No deliverables match this filter.
          </p>
        ) : (
          <ul className="divide-y">
            {visible.map((row) => (
              <DeliverableRow
                key={row.lineItemId}
                row={row}
                campaignId={campaignId}
                campaignStatus={campaignStatus}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function ApproveAllButton({
  deliverableIds,
  autoRelease,
}: {
  deliverableIds: string[];
  autoRelease: boolean;
}) {
  const { confirmApprove, approvePending } = useBulkSettlement();

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="ml-auto text-xs"
      disabled={approvePending}
      onClick={() => confirmApprove({ deliverableIds, autoRelease })}
    >
      {approvePending ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <Check className="size-3.5" />
      )}
      Approve all
    </Button>
  );
}

function DeliverableRow({
  row,
  campaignId,
  campaignStatus,
}: {
  row: SettlementRow;
  campaignId: string;
  campaignStatus: CampaignStatus;
}) {
  const router = useRouter();
  const { approvingIds } = useBulkSettlement();
  const [confirmingApprove, setConfirmingApprove] = useState(false);
  // Selecting a menu item closes the menu during pointerup, so the gesture's
  // trailing click lands on the row and would navigate. Suppress row clicks
  // while the menu is open and until the frame after it closes.
  const suppressRowClick = useRef(false);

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

  const bulkApproving =
    row.deliverable != null && approvingIds.has(row.deliverable.id);
  const optimisticStatus = deriveOptimisticStatus(
    row.deliverable?.status ?? null,
    {
      approving: approve.isPending || bulkApproving,
      reverting: unapprove.isPending,
    },
  );
  const optimisticRow: SettlementRow = {
    ...row,
    deliverable:
      row.deliverable && optimisticStatus
        ? { ...row.deliverable, status: optimisticStatus }
        : row.deliverable,
  };

  const active = campaignStatus === "active";
  const phrase = deliverableStatusPhrase(optimisticRow);
  const autoRelease = willAutoRelease(row);
  const detailHref = row.deliverable
    ? `/admin/campaigns/${campaignId}/deliverables/${row.deliverable.id}`
    : null;
  const trackedLink = row.trackedLink;

  const runApprove = () => {
    if (!row.deliverable) return;
    approve.execute({ deliverableId: row.deliverable.id });
  };

  const showApprove = active && optimisticRow.deliverable?.status === "pending";
  const showUndo =
    active &&
    optimisticRow.deliverable?.status === "approved" &&
    !row.payout?.transferId;

  return (
    <li
      onClick={(event) => {
        if (!detailHref || suppressRowClick.current) return;
        const target = event.target as HTMLElement;
        if (target.closest('a,button,[data-slot="dropdown-menu-content"]'))
          return;
        router.push(detailHref);
      }}
      onKeyDown={(event) => {
        if (!detailHref || event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          router.push(detailHref);
        }
      }}
      role={detailHref ? "link" : undefined}
      tabIndex={detailHref ? 0 : undefined}
      style={{ viewTransitionName: `row-${row.lineItemId}` }}
      className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30 ${
        detailHref ? "cursor-pointer active:bg-muted/50" : ""
      }`}
    >
      <span className="w-0 min-w-0 flex-[2]">
        <span className="block truncate text-sm font-medium text-foreground/80">
          {row.brief}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {row.creatorName}
        </span>
      </span>
      <span className="flex w-0 min-w-0 flex-[1.5] items-center justify-between gap-2">
        {trackedLink ? (
          <>
            <span className="min-w-0">
              <CopyLink shortUrl={trackedLink.shortUrl} />
            </span>
            {row.clicks.tracked && <ClicksBadge clicks={row.clicks} />}
          </>
        ) : (
          <span className="text-xs text-muted-foreground">not tracked</span>
        )}
      </span>
      <span className="flex w-40 shrink-0 items-center justify-end">
        <span
          className={`text-right text-xs leading-tight ${statusToneClass(phrase.tone)}`}
        >
          {phrase.label}
        </span>
      </span>
      <span className="flex w-8 shrink-0 items-center justify-end">
        <DropdownMenu
          onOpenChange={(open) => {
            if (open) {
              suppressRowClick.current = true;
            } else {
              requestAnimationFrame(() => {
                suppressRowClick.current = false;
              });
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Row actions"
              className="text-muted-foreground"
              disabled={approve.isPending || unapprove.isPending}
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
            {showUndo && (
              <DropdownMenuItem
                onSelect={() => {
                  if (row.deliverable) {
                    unapprove.execute({ deliverableId: row.deliverable.id });
                  }
                }}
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
      </span>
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
          isPending={approve.isPending}
        />
      )}
    </li>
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
