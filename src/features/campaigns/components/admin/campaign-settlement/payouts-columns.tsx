"use client";

import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import {
  CreatorsIcon,
  ExternalLinkIcon,
  InvoicesIcon,
  MoreIcon,
  PayoutsIcon,
  RetryIcon,
  SendIcon,
} from "@/components/icons";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { IdentityCell } from "@/components/shared/identity-cell";
import { formatMoneyCellText, MoneyCell } from "@/components/shared/money-cell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  grossCents,
  NL_VAT_INCLUSIVE_LABEL,
} from "@/features/campaigns/invoice-totals";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions";
import { ReleaseAnywayDialog } from "@/features/payouts/components/admin/release-anyway-dialog";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions";
import type { ColumnDef } from "@/lib/table-features";
import { cn } from "@/lib/utils";
import { whenSucceeded } from "@/lib/when-succeeded";
import {
  isRowSelfBillingRetryable,
  statusPhrase,
  statusToneClass,
} from "./row-status";
import { type SelectionGate, selectColumn } from "./settlement-table";
import type { SettlementRow } from "./types";

export function releaseGate(
  row: SettlementRow,
  releaseLock: string | null,
): SelectionGate {
  if (releaseLock) return { eligible: false, reason: releaseLock };
  if (row.eligible && row.payout) return { eligible: true };
  if (row.payout?.transferId) {
    return { eligible: false, reason: "Already released" };
  }
  return { eligible: false, reason: "Not ready to release" };
}

function rowName(row: SettlementRow) {
  return [row.creatorName, row.brief.trim()].filter(Boolean).join(": ");
}

/** Ready to release first, then still-waiting rows, then everything settled. */
export function releaseRank(row: SettlementRow) {
  if (row.eligible) return 0;
  return row.payout?.transferId ? 2 : 1;
}

export function createPayoutColumns({
  currency,
  selectable,
  releaseLock,
}: {
  currency: string;
  selectable: boolean;
  releaseLock: string | null;
}): ColumnDef<SettlementRow>[] {
  return [
    ...(selectable
      ? [
          selectColumn({
            gate: (row: SettlementRow) => releaseGate(row, releaseLock),
            allLabel: "Select all releasable payouts",
            rowLabel: (row) => `Select payout to ${rowName(row)}`,
          }),
        ]
      : []),
    {
      id: "creator",
      accessorFn: (row) => `${row.creatorName} ${row.brief}`,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Creator" />
      ),
      cell: ({ row }) => {
        const phrase = statusPhrase(row.original);
        return (
          <IdentityCell
            primary={row.original.creatorName}
            secondary={
              <>
                {row.original.brief && (
                  <span className="block truncate" title={row.original.brief}>
                    {row.original.brief}
                  </span>
                )}
                <span
                  className={cn(
                    "block whitespace-normal @min-[40rem]:hidden",
                    statusToneClass(phrase.tone),
                  )}
                >
                  {phrase.label}
                </span>
              </>
            }
            secondaryClassName={cn(
              !row.original.brief && "@min-[40rem]:hidden",
            )}
          />
        );
      },
      enableHiding: false,
      minSize: 200,
    },
    {
      id: "amount",
      accessorFn: (row) => row.amountCents,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Amount" align="right" />
      ),
      cell: ({ row }) => <AmountCell row={row.original} currency={currency} />,
      size: 140,
      meta: { mobileSize: 112 },
    },
    {
      id: "payoutStatus",
      accessorFn: (row) => statusPhrase(row).label,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" align="right" />
      ),
      cell: ({ row }) => {
        const phrase = statusPhrase(row.original);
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
      },
      sortFn: (a, b) => releaseRank(a.original) - releaseRank(b.original),
      size: 200,
      meta: { hideOnMobile: true },
    },
    {
      id: "actions",
      cell: ({ row }) => (
        <PayoutRowMenu
          row={row.original}
          currency={currency}
          releaseLock={releaseLock}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 48,
    },
  ];
}

function AmountCell({
  row,
  currency,
}: {
  row: SettlementRow;
  currency: string;
}) {
  const payout = row.payout;
  const grossAmountCents = grossCents(row.amountCents, row.vatTreatment);
  const approx =
    row.creatorCurrency.toUpperCase() !== currency.toUpperCase()
      ? payout?.transferAmount != null && payout.transferCurrency != null
        ? formatMoneyCellText(payout.transferAmount, payout.transferCurrency)
        : row.estimatedCents != null
          ? formatMoneyCellText(row.estimatedCents, row.creatorCurrency)
          : null
      : null;

  return (
    <div>
      <MoneyCell amountCents={grossAmountCents} currency={currency} />
      {row.vatTreatment === "nl_vat" && (
        <p className="mt-0.5 text-right text-muted-foreground text-xs">
          {NL_VAT_INCLUSIVE_LABEL}
        </p>
      )}
      {approx && (
        <p className="mt-0.5 text-right font-mono text-muted-foreground text-xs tabular-nums">
          ≈ {approx}
        </p>
      )}
    </div>
  );
}

export function rowMenuItems(row: SettlementRow, releaseLock: string | null) {
  return {
    showRelease: releaseGate(row, releaseLock).eligible,
    showReleaseAnyway: !releaseLock && row.releasableBeforePaid,
    showRetry: isRowSelfBillingRetryable(row),
  };
}

function PayoutRowMenu({
  row,
  currency,
  releaseLock,
}: {
  row: SettlementRow;
  currency: string;
  releaseLock: string | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [releasingAnyway, setReleasingAnyway] = useState(false);

  const release = useAction(adminReleaseSinglePayoutAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to release payout"),
  });
  const retry = useAction(adminRetrySelfBilledInvoiceAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to retry self-billed invoice"),
  });

  const amountLabel = formatMoneyCellText(
    grossCents(row.amountCents, row.vatTreatment),
    currency,
  );
  const payout = row.payout;
  const selfBilledUrl = payout?.selfBilledUrl ?? null;
  const { showRelease, showReleaseAnyway, showRetry } = rowMenuItems(
    row,
    releaseLock,
  );

  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${rowName(row)}, ${amountLabel}`}
            className="text-muted-foreground"
            disabled={release.isPending || retry.isPending}
          >
            <MoreIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {showRelease && (
            <DropdownMenuItem onSelect={() => setConfirming(true)}>
              <SendIcon />
              Release payout
            </DropdownMenuItem>
          )}
          {showReleaseAnyway && (
            <DropdownMenuItem onSelect={() => setReleasingAnyway(true)}>
              <SendIcon />
              Release anyway
            </DropdownMenuItem>
          )}
          {showRetry && payout && (
            <DropdownMenuItem
              onSelect={() =>
                whenSucceeded(retry.executeAsync({ payoutId: payout.id }), () =>
                  toast.success("Self-billed invoice issued"),
                )
              }
            >
              <RetryIcon />
              Retry self-billed invoice
            </DropdownMenuItem>
          )}
          {(showRelease || showReleaseAnyway || showRetry) && (
            <DropdownMenuSeparator />
          )}
          <DropdownMenuItem asChild>
            <Link href={`/admin/creators/${row.creatorOrganizationId}`}>
              <CreatorsIcon />
              View creator
            </Link>
          </DropdownMenuItem>
          {payout && (
            <DropdownMenuItem asChild>
              <Link href={`/admin/payouts/${payout.id}`}>
                <PayoutsIcon />
                View payout
              </Link>
            </DropdownMenuItem>
          )}
          {selfBilledUrl && (
            <DropdownMenuItem asChild>
              <a href={selfBilledUrl} target="_blank" rel="noreferrer">
                <InvoicesIcon />
                View self-billed invoice
                <ExternalLinkIcon className="ml-auto size-3.5 text-muted-foreground" />
              </a>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirming && payout && (
        <ConfirmDialog
          open
          onOpenChange={setConfirming}
          title={`Release ${row.creatorName}'s payout?`}
          description={`This transfers ${amountLabel} to ${row.creatorName} via Stripe. This action cannot be undone.`}
          confirmLabel="Release now"
          onConfirm={() => {
            void whenSucceeded(
              release.executeAsync({ payoutId: payout.id }),
              () => toast.success(`Released payout to ${row.creatorName}`),
            );
            setConfirming(false);
          }}
          isPending={release.isPending}
        />
      )}
      {showReleaseAnyway && payout && (
        <ReleaseAnywayDialog
          payoutId={payout.id}
          creatorName={row.creatorName}
          amountFormatted={amountLabel}
          open={releasingAnyway}
          onOpenChange={setReleasingAnyway}
        />
      )}
    </div>
  );
}
