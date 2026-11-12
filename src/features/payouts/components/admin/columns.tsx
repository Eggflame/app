"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { formatMoneyCellText, MoneyCell } from "@/components/shared/money-cell";
import { Placeholder } from "@/components/shared/placeholder";
import { StatusBadge } from "@/components/shared/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_RELEASE_MESSAGE,
} from "@/features/campaigns/lock";
import { PayoutRowMenu } from "@/features/payouts/components/admin/payout-row-menu";
import {
  type PayoutEligibility,
  releasablePayoutGate,
} from "@/features/payouts/eligibility";
import { useClientLocale } from "@/hooks/use-client-locale";

// One row per `Payout`. Build from `getAllPayoutsForAdminList` so derived
// fields (feeShareCents/amountCents/invoice) are precomputed at server time.
export type AdminPayoutRow = {
  id: string;
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string } | null;
  campaign: {
    id: string;
    name: string;
    status: string;
    archivedAt: Date | null;
    currency: string;
    totalCents: number;
  };
  lineItemAmountCents: number;
  deliverable: { status: string } | null;
  feeShareCents: number;
  /** What the brand paid for this payout: line-item + fee share. */
  amountCents: number;
  /** What the creator receives: line-item amount (== amountCents - feeShareCents). */
  creatorAmountCents: number;
  currency: string;
  /**
   * Second Amount row in the creator's own currency. "estimate" is an FX
   * conversion of the unreleased amount; "actual" is what the transfer really
   * paid out. Null when currencies match or no rate is available.
   */
  creatorCurrencyAmount: {
    cents: number;
    currency: string;
    kind: "estimate" | "actual";
  } | null;
  invoice: {
    statusKey: string;
    amountDueCents: number;
    amountPaidCents: number;
    paidAt: Date | null;
    fundsAvailableAt: Date | null;
  } | null;
  payout: {
    stripeTransferId: string | null;
    transferCreatedAt: Date | null;
  };
  selfBilledInvoice: {
    number: string | null;
    hostedUrl: string | null;
    pdfUrl: string | null;
  } | null;
};

function CreatorCurrencyAmount({
  amount,
}: {
  amount: NonNullable<AdminPayoutRow["creatorCurrencyAmount"]>;
}) {
  const locale = useClientLocale();
  return (
    <div className="text-right font-mono text-muted-foreground text-xs tabular-nums">
      {amount.kind === "estimate" && "~ "}
      {formatMoneyCellText(amount.cents, amount.currency, locale)}
    </div>
  );
}

function payoutStatusFromRow(row: AdminPayoutRow): string {
  if (row.payout.stripeTransferId) return "released";
  if (row.invoice?.statusKey === "paid") return "pending";
  return "awaiting_payment";
}

const PAYOUT_STATUS_PRIORITY: Record<string, number> = {
  pending: 0,
  awaiting_payment: 1,
  released: 2,
};

/** Exported so the select-all header and bulk-release confirmation share the per-row gate logic. */
export function rowReleasableGate(row: AdminPayoutRow): PayoutEligibility {
  if (isCampaignLocked(row.campaign)) {
    return { eligible: false, reason: LOCKED_CAMPAIGN_RELEASE_MESSAGE };
  }
  return releasablePayoutGate({
    payout: { stripeTransferId: row.payout.stripeTransferId },
    invoice: row.invoice
      ? {
          stripeInvoiceStatus: row.invoice.statusKey,
          fundsAvailableAt: row.invoice.fundsAvailableAt,
        }
      : null,
    deliverable: row.deliverable,
    lineItem: { amount: row.lineItemAmountCents },
  });
}

export const columns: ColumnDef<AdminPayoutRow>[] = [
  {
    id: "select",
    // Header checkbox only acts on rows passing `releasablePayoutGate`; ineligible rows stay unselected.
    header: ({ table }) => {
      const visible = table.getRowModel().rows;
      const eligible = visible.filter(
        (r) => rowReleasableGate(r.original).eligible,
      );
      if (eligible.length === 0) {
        return <Checkbox disabled aria-label="No releasable rows" />;
      }
      const selectedEligible = eligible.filter((r) => r.getIsSelected());
      const allSelected = selectedEligible.length === eligible.length;
      const someSelected = selectedEligible.length > 0 && !allSelected;
      return (
        <Checkbox
          checked={allSelected ? true : someSelected ? "indeterminate" : false}
          onCheckedChange={(value) => {
            const shouldSelect = value === true;
            for (const r of eligible) r.toggleSelected(shouldSelect);
          }}
          aria-label="Select all releasable rows"
        />
      );
    },
    cell: ({ row }) => {
      const gate = rowReleasableGate(row.original);
      const checkbox = (
        <Checkbox
          checked={row.getIsSelected()}
          disabled={!gate.eligible}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select payout"
        />
      );
      if (gate.eligible) return checkbox;
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>{checkbox}</span>
          </TooltipTrigger>
          <TooltipContent>{gate.reason}</TooltipContent>
        </Tooltip>
      );
    },
    enableSorting: false,
    enableHiding: false,
    size: 32,
  },
  {
    id: "creator",
    accessorFn: (row) => row.creator?.name ?? "",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => (
      <div>{row.original.creator?.name ?? <Placeholder />}</div>
    ),
    meta: {
      label: "Creator",
    },
    enableGlobalFilter: true,
  },
  {
    id: "campaign",
    accessorFn: (row) => row.campaign.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Campaign" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">{row.original.campaign.name}</div>
    ),
    meta: {
      label: "Campaign",
    },
    enableGlobalFilter: true,
  },
  {
    id: "payoutStatus",
    accessorFn: (row) => payoutStatusFromRow(row),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => (
      <StatusBadge status={payoutStatusFromRow(row.original)} />
    ),
    sortingFn: (a, b) => {
      const ap = PAYOUT_STATUS_PRIORITY[payoutStatusFromRow(a.original)] ?? 99;
      const bp = PAYOUT_STATUS_PRIORITY[payoutStatusFromRow(b.original)] ?? 99;
      return ap - bp;
    },
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      label: "Status",
      variant: "multiSelect",
      options: [
        { label: "Released", value: "released" },
        { label: "Pending", value: "pending" },
        { label: "Awaiting Payment", value: "awaiting_payment" },
      ],
    },
    enableColumnFilter: true,
    size: 140,
  },
  {
    id: "releasedAt",
    accessorFn: (row) => row.payout.transferCreatedAt ?? new Date(0),
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        label="Released at"
        align="right"
      />
    ),
    cell: ({ row }) => (
      <div className="text-right">
        <DateCell date={row.original.payout.transferCreatedAt} />
      </div>
    ),
    meta: { label: "Released at" },
    size: 160,
  },
  {
    id: "creatorAmount",
    accessorFn: (row) => row.creatorAmountCents,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" align="right" />
    ),
    cell: ({ row, table }) => (
      <div>
        <MoneyCell
          amountCents={row.original.creatorAmountCents}
          currency={row.original.currency}
          showCurrencyCode={table.options.meta?.showCurrencyCode}
        />
        {row.original.creatorCurrencyAmount && (
          <CreatorCurrencyAmount amount={row.original.creatorCurrencyAmount} />
        )}
      </div>
    ),
    meta: { label: "Creator amount" },
    size: 140,
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const payout = row.original;
      const sbi = payout.selfBilledInvoice;
      return (
        <PayoutRowMenu
          payoutId={payout.id}
          creatorName={payout.creator?.name ?? "the creator"}
          amountFormatted={formatMoneyCellText(
            payout.creatorAmountCents,
            payout.currency,
          )}
          selfBilledInvoiceUrl={sbi ? (sbi.hostedUrl ?? sbi.pdfUrl) : null}
          releasable={rowReleasableGate(payout).eligible}
        />
      );
    },
    enableSorting: false,
    enableHiding: false,
    size: 56,
  },
];

// Kept for backwards compatibility with the legacy data-table import path.
// Will be removed when no consumer references it.
export type PayoutRow = AdminPayoutRow;
