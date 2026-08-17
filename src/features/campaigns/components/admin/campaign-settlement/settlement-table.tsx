"use client";

import { Check, Copy, Loader2, RotateCcw, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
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
      <div className="mb-2 flex items-center gap-1.5">
        {FILTERS.map((f) => {
          const count = rows.filter(f.match).length;
          if (count === 0 && filter !== f.key) return null;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => withViewTransition(() => setFilter(f.key))}
              className={`h-6 rounded-full border px-2.5 text-xs transition-colors ${
                filter === f.key
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              {f.label} · {count}
            </button>
          );
        })}
      </div>
      <div className="overflow-hidden rounded-lg border">
        <div className="flex items-center gap-3 border-b px-4 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
          <span className="w-0 min-w-0 flex-[2]">DELIVERABLE</span>
          <span className="w-0 min-w-0 flex-[1.5]">LINK</span>
          <span className="w-28 shrink-0 text-right">AMOUNT</span>
          <span className="w-40 shrink-0 text-right">STATUS</span>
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

  let nextAction: React.ReactNode = null;
  if (active && optimisticRow.deliverable?.status === "pending") {
    nextAction = (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs"
        disabled={approve.isPending}
        onClick={() => (autoRelease ? setConfirming("approve") : runApprove())}
      >
        {approve.isPending ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          <Check className="size-3" />
        )}
        Approve
      </Button>
    );
  } else if (row.payout?.selfBilling === "failed" && row.payout.transferId) {
    const payoutId = row.payout.id;
    nextAction = (
      <Button
        variant="outline"
        size="sm"
        className="h-7 border-destructive/40 px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
        disabled={retry.isPending}
        onClick={() => retry.execute({ payoutId })}
      >
        {retry.isPending ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          <RotateCcw className="size-3" />
        )}
        Retry invoice
      </Button>
    );
  } else if (row.eligible && row.payout) {
    nextAction = (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs"
        disabled={release.isPending}
        onClick={() => setConfirming("release")}
      >
        {release.isPending ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          <Send className="size-3" />
        )}
        Release
      </Button>
    );
  }

  return (
    <li
      onClick={(event) => {
        if (!detailHref) return;
        const target = event.target as HTMLElement;
        if (target.closest("a,button")) return;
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
        <Link
          href={`/admin/creators/${row.creatorOrganizationId}`}
          onClick={(event) => event.stopPropagation()}
          className="mt-0.5 block truncate text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {row.creatorName}
        </Link>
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
        {nextAction ?? (
          <span className="text-right">
            <span
              className={`block text-xs leading-tight ${statusToneClass(phrase.tone)}`}
            >
              {phrase.label}
            </span>
            {active &&
              optimisticRow.deliverable?.status === "approved" &&
              !row.payout?.transferId && (
                <button
                  type="button"
                  disabled={unapprove.isPending}
                  onClick={() => {
                    if (!row.deliverable) return;
                    unapprove.execute({ deliverableId: row.deliverable.id });
                  }}
                  className="mt-0.5 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Undo approval
                </button>
              )}
          </span>
        )}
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
