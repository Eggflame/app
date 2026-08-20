"use client";

import {
  ArrowUpRight,
  Banknote,
  Check,
  Copy,
  FileText,
  MoreVertical,
  RotateCcw,
  Send,
  Undo2,
  User,
} from "lucide-react";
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
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency } from "@/lib/format";
import { useBulkSettlement } from "./bulk-settlement-provider";
import { ClicksBadge } from "./clicks-badge";
import { deriveOptimisticStatus, willAutoRelease } from "./derive-row-action";
import { actionRank, statusPhrase, statusToneClass } from "./row-status";
import type { SettlementRow } from "./types";
import { withViewTransition } from "./view-transition";

const FILTERS = [
  { key: "all", label: "All", match: () => true },
  {
    key: "needs-action",
    label: "Needs action",
    match: (row: SettlementRow) => actionRank(row) <= 2,
  },
  {
    key: "waiting",
    label: "Waiting",
    match: (row: SettlementRow) => actionRank(row) === 3,
  },
  {
    key: "settled",
    label: "Settled",
    match: (row: SettlementRow) => actionRank(row) === 4,
  },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

export function SettlementTable({
  rows,
  currency,
  campaignId,
  campaignStatus,
}: {
  rows: SettlementRow[];
  currency: string;
  campaignId: string;
  campaignStatus: CampaignStatus;
}) {
  const [filter, setFilter] = useState<FilterKey>("all");

  const active = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const visible = rows
    .filter(active.match)
    .sort((a, b) => actionRank(a) - actionRank(b));

  return (
    <section>
      {rows.length > 1 && (
        <div className="mb-2 flex items-center gap-1.5">
          {FILTERS.map((f) => {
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
        </div>
      )}
      <div className="overflow-hidden rounded-lg border">
        <div className="flex items-center gap-3 border-b px-4 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
          <span className="w-0 min-w-0 flex-[2]">DELIVERABLE</span>
          <span className="w-0 min-w-0 flex-[1.5]">LINK</span>
          <span className="w-28 shrink-0 text-right">AMOUNT</span>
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
              <TableRow
                key={row.lineItemId}
                row={row}
                currency={currency}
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

function TableRow({
  row,
  currency,
  campaignId,
  campaignStatus,
}: {
  row: SettlementRow;
  currency: string;
  campaignId: string;
  campaignStatus: CampaignStatus;
}) {
  const router = useRouter();
  const { approvingIds } = useBulkSettlement();
  const [confirming, setConfirming] = useState<"approve" | "release" | null>(
    null,
  );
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
  const release = useAction(adminReleaseSinglePayoutAction, {
    onSuccess: () => toast.success(`Released payout to ${row.creatorName}`),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payout"),
  });
  const retry = useAction(adminRetrySelfBilledInvoiceAction, {
    onSuccess: () => toast.success("Self-billed invoice issued"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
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
  const phrase = statusPhrase(optimisticRow);
  const autoRelease = willAutoRelease(row);
  const amountLabel = formatCurrency(row.amountCents, currency);
  const detailHref = row.deliverable
    ? `/admin/campaigns/${campaignId}/deliverables/${row.deliverable.id}`
    : null;

  const approx =
    row.creatorCurrency.toUpperCase() !== currency.toUpperCase()
      ? row.payout?.transferAmount != null &&
        row.payout.transferCurrency != null
        ? formatCurrency(row.payout.transferAmount, row.payout.transferCurrency)
        : row.estimatedCents != null
          ? formatCurrency(row.estimatedCents, row.creatorCurrency)
          : null
      : null;

  const runApprove = () => {
    if (!row.deliverable) return;
    approve.execute({ deliverableId: row.deliverable.id });
  };

  const payoutId = row.payout?.id ?? null;
  const selfBilledUrl = row.payout?.selfBilledUrl ?? null;
  const trackedLink = row.trackedLink;

  const showApprove = active && optimisticRow.deliverable?.status === "pending";
  const showUndo =
    active &&
    optimisticRow.deliverable?.status === "approved" &&
    !row.payout?.transferId;
  const showRelease = row.eligible && row.payout != null;
  const showRetry =
    row.payout?.selfBilling === "failed" && row.payout.transferId != null;
  const showCopyLink = trackedLink != null;
  const showViewPayout = payoutId != null;
  const showViewInvoice = selfBilledUrl != null;
  const hasStateActions = showApprove || showUndo || showRelease || showRetry;
  const anyActionPending =
    approve.isPending ||
    unapprove.isPending ||
    release.isPending ||
    retry.isPending;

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
        {row.trackedLink ? (
          <>
            <span className="min-w-0">
              <CopyLink shortUrl={row.trackedLink.shortUrl} />
            </span>
            {row.clicks.tracked && <ClicksBadge clicks={row.clicks} />}
          </>
        ) : (
          <span className="text-xs text-muted-foreground">not tracked</span>
        )}
      </span>
      <span className="w-28 shrink-0 overflow-hidden text-right">
        <span className="block font-mono text-sm tabular-nums">
          {amountLabel}
        </span>
        {approx && (
          <span className="mt-0.5 block font-mono text-xs tabular-nums text-muted-foreground">
            ≈ {approx}
          </span>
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
              disabled={anyActionPending}
            >
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {showApprove && (
              <DropdownMenuItem
                onSelect={() =>
                  autoRelease ? setConfirming("approve") : runApprove()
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
            {showRelease && (
              <DropdownMenuItem onSelect={() => setConfirming("release")}>
                <Send />
                Release payout
              </DropdownMenuItem>
            )}
            {showRetry && payoutId && (
              <DropdownMenuItem onSelect={() => retry.execute({ payoutId })}>
                <RotateCcw />
                Retry self-billed invoice
              </DropdownMenuItem>
            )}
            {hasStateActions && <DropdownMenuSeparator />}
            {showCopyLink && trackedLink && (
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
            {showCopyLink && <DropdownMenuSeparator />}
            <DropdownMenuItem asChild>
              <Link href={`/admin/creators/${row.creatorOrganizationId}`}>
                <User />
                View creator
              </Link>
            </DropdownMenuItem>
            {showViewPayout && payoutId && (
              <DropdownMenuItem asChild>
                <Link href={`/admin/payouts/${payoutId}`}>
                  <Banknote />
                  View payout
                </Link>
              </DropdownMenuItem>
            )}
            {showViewInvoice && selfBilledUrl && (
              <DropdownMenuItem asChild>
                <a href={selfBilledUrl} target="_blank" rel="noreferrer">
                  <FileText />
                  View self-billed invoice
                  <ArrowUpRight className="ml-auto size-3.5 text-muted-foreground" />
                </a>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
      {confirming === "approve" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={`Release ${row.creatorName}'s payout now?`}
          description={`The invoice is paid and ${row.creatorName} is on auto-payout, so approving transfers the payout immediately. This can't be undone once the transfer fires.`}
          confirmLabel="Approve & release"
          onConfirm={() => {
            runApprove();
            setConfirming(null);
          }}
          isPending={approve.isPending}
        />
      )}
      {confirming === "release" && row.payout && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={`Release ${row.creatorName}'s payout?`}
          description={`This transfers ${amountLabel} to ${row.creatorName} via Stripe. This action cannot be undone.`}
          confirmLabel="Release now"
          onConfirm={() => {
            if (row.payout) release.execute({ payoutId: row.payout.id });
            setConfirming(null);
          }}
          isPending={release.isPending}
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
