"use client";

import {
  ArrowUpRight,
  Banknote,
  FileText,
  Loader2,
  MoreVertical,
  RotateCcw,
  Send,
  User,
} from "lucide-react";
import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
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
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import { formatCurrency } from "@/lib/format";
import { useBulkSettlement } from "./bulk-settlement-provider";
import { statusPhrase, statusToneClass } from "./row-status";
import type { SettlementRow } from "./types";

/** Ready to release first, then still-waiting rows, then everything settled. */
function releaseRank(row: SettlementRow) {
  if (row.eligible) return 0;
  return row.payout?.transferId ? 2 : 1;
}

export function PayoutsTable({
  rows,
  currency,
}: {
  rows: SettlementRow[];
  currency: string;
}) {
  const visible = [...rows].sort((a, b) => releaseRank(a) - releaseRank(b));
  const releasable = rows.filter(
    (
      row,
    ): row is SettlementRow & {
      payout: NonNullable<SettlementRow["payout"]>;
    } => row.eligible && row.payout != null,
  );

  return (
    <section>
      {releasable.length > 0 && (
        <div className="mb-2 flex items-center justify-end">
          <ReleaseAllButton
            payoutIds={releasable.map((row) => row.payout.id)}
            creatorNames={releasable.map((row) => row.creatorName)}
            sumLabel={formatCurrency(
              releasable.reduce((acc, row) => acc + row.amountCents, 0),
              currency,
            )}
          />
        </div>
      )}
      <div className="overflow-hidden rounded-lg border">
        <div className="flex items-center gap-3 border-b px-4 py-2 text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
          <span className="w-0 min-w-0 flex-[2]">CREATOR</span>
          <span className="w-28 shrink-0 text-right">AMOUNT</span>
          <span className="w-44 shrink-0 text-right">STATUS</span>
          <span className="w-8 shrink-0" />
        </div>
        {visible.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No payouts on this campaign yet.
          </p>
        ) : (
          <ul className="divide-y">
            {visible.map((row) => (
              <PayoutRow key={row.lineItemId} row={row} currency={currency} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function ReleaseAllButton({
  payoutIds,
  creatorNames,
  sumLabel,
}: {
  payoutIds: string[];
  creatorNames: string[];
  sumLabel: string;
}) {
  const { confirmRelease, releasePending } = useBulkSettlement();

  return (
    <Button
      type="button"
      size="sm"
      className="text-xs"
      disabled={releasePending}
      onClick={() => confirmRelease({ payoutIds, creatorNames, sumLabel })}
    >
      {releasePending ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <Send className="size-3.5" />
      )}
      Release {sumLabel}
    </Button>
  );
}

function PayoutRow({
  row,
  currency,
}: {
  row: SettlementRow;
  currency: string;
}) {
  const [confirming, setConfirming] = useState(false);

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

  const phrase = statusPhrase(row);
  const amountLabel = formatCurrency(row.amountCents, currency);
  const payout = row.payout;
  const selfBilledUrl = payout?.selfBilledUrl ?? null;

  const approx =
    row.creatorCurrency.toUpperCase() !== currency.toUpperCase()
      ? payout?.transferAmount != null && payout.transferCurrency != null
        ? formatCurrency(payout.transferAmount, payout.transferCurrency)
        : row.estimatedCents != null
          ? formatCurrency(row.estimatedCents, row.creatorCurrency)
          : null
      : null;

  const showRelease = row.eligible && payout != null;
  const showRetry =
    payout?.selfBilling === "failed" && payout.transferId != null;

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="w-0 min-w-0 flex-[2]">
        <span className="block truncate text-sm font-medium text-foreground/80">
          {row.creatorName}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {row.brief}
        </span>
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
      <span className="flex w-44 shrink-0 items-center justify-end">
        <span
          className={`text-right text-xs leading-tight ${statusToneClass(phrase.tone)}`}
        >
          {phrase.label}
        </span>
      </span>
      <span className="flex w-8 shrink-0 items-center justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Row actions"
              className="text-muted-foreground"
              disabled={release.isPending || retry.isPending}
            >
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {showRelease && (
              <DropdownMenuItem onSelect={() => setConfirming(true)}>
                <Send />
                Release payout
              </DropdownMenuItem>
            )}
            {showRetry && payout && (
              <DropdownMenuItem
                onSelect={() => retry.execute({ payoutId: payout.id })}
              >
                <RotateCcw />
                Retry self-billed invoice
              </DropdownMenuItem>
            )}
            {(showRelease || showRetry) && <DropdownMenuSeparator />}
            <DropdownMenuItem asChild>
              <Link href={`/admin/creators/${row.creatorOrganizationId}`}>
                <User />
                View creator
              </Link>
            </DropdownMenuItem>
            {payout && (
              <DropdownMenuItem asChild>
                <Link href={`/admin/payouts/${payout.id}`}>
                  <Banknote />
                  View payout
                </Link>
              </DropdownMenuItem>
            )}
            {selfBilledUrl && (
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
      {confirming && payout && (
        <ConfirmDialog
          open
          onOpenChange={setConfirming}
          title={`Release ${row.creatorName}'s payout?`}
          description={`This transfers ${amountLabel} to ${row.creatorName} via Stripe. This action cannot be undone.`}
          confirmLabel="Release now"
          onConfirm={() => {
            release.execute({ payoutId: payout.id });
            setConfirming(false);
          }}
          isPending={release.isPending}
        />
      )}
    </li>
  );
}
