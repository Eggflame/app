"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  type EligibilityVerdict,
  releasablePayoutGate,
} from "@/features/eligibility/eligibility";
import { projectInvoiceForDisplay } from "@/features/invoices/display";
import { formatCurrency, formatDate } from "@/lib/format";
import { ReleaseSinglePayoutButton } from "./release-single-payout-button";

/**
 * One row per `Payout`. Build from `getAllPayoutsForAdminList` so
 * `feeShareCents` / `amountCents` / `invoice` are precomputed at
 * server time — the cells stay pure and the column accessors line up
 * with the data shape for sorting.
 */
export type AdminPayoutRow = {
  id: string;
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string } | null;
  campaign: {
    id: string;
    name: string;
    status: string;
    currency: string;
    totalCents: number;
  };
  lineItemAmountCents: number;
  feeShareCents: number;
  /** What the brand paid for this payout: line-item + fee share. */
  amountCents: number;
  /** What the creator receives: line-item amount (== amountCents - feeShareCents). */
  creatorAmountCents: number;
  currency: string;
  invoice: {
    statusKey: string;
    amountDueCents: number;
    amountPaidCents: number;
    paidAt: Date | null;
  } | null;
  payout: {
    stripeTransferId: string | null;
    transferCreatedAt: Date | null;
  };
};

function payoutStatusFromRow(row: AdminPayoutRow): string {
  if (row.payout.stripeTransferId) return "released";
  if (row.invoice?.statusKey === "paid") return "pending";
  return "awaiting_payment";
}

/**
 * Same gate the per-row Release button uses, exported so the data-table
 * (select-all header, bulk-release confirmation) can answer "is this
 * row releasable right now?" without re-deriving the rule.
 */
export function rowReleasableGate(row: AdminPayoutRow): EligibilityVerdict {
  return releasablePayoutGate({
    payout: { stripeTransferId: row.payout.stripeTransferId },
    invoice: row.invoice
      ? { stripeInvoiceStatus: row.invoice.statusKey }
      : null,
    campaign: { status: row.campaign.status },
    lineItem: { amount: row.lineItemAmountCents },
  });
}

export const columns: ColumnDef<AdminPayoutRow>[] = [
  {
    id: "select",
    // The header checkbox selects only *eligible* visible rows (the ones
    // that would pass `releasablePayoutGate`). Mixed state shows when
    // some — but not all — eligible rows are already selected.
    header: ({ table }) => {
      const visible = table.getRowModel().rows;
      const eligible = visible.filter(
        (r) => rowReleasableGate(r.original).allowed,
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
          disabled={!gate.allowed}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select payout"
        />
      );
      if (gate.allowed) return checkbox;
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
    id: "brand",
    accessorFn: (row) => row.brand.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Brand" />
    ),
    cell: ({ row }) => (
      <div className="font-medium">{row.original.brand.name}</div>
    ),
    meta: {
      label: "Brand",
      placeholder: "Search brands...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "creator",
    accessorFn: (row) => row.creator?.name ?? "",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {row.original.creator?.name ?? "—"}
      </div>
    ),
    meta: { label: "Creator" },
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
    meta: { label: "Campaign" },
  },
  {
    id: "amount",
    accessorFn: (row) => row.amountCents,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" />
    ),
    cell: ({ row }) => (
      <div className="font-mono tabular-nums">
        {formatCurrency(row.original.amountCents, row.original.currency)}
      </div>
    ),
    meta: { label: "Amount" },
  },
  {
    id: "feeShare",
    accessorFn: (row) => row.feeShareCents,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Platform fee" />
    ),
    cell: ({ row }) => (
      <div className="font-mono tabular-nums text-muted-foreground">
        {formatCurrency(row.original.feeShareCents, row.original.currency)}
      </div>
    ),
    meta: { label: "Platform fee" },
  },
  {
    id: "creatorAmount",
    accessorFn: (row) => row.creatorAmountCents,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator amount" />
    ),
    cell: ({ row }) => (
      <div className="font-mono tabular-nums">
        {formatCurrency(row.original.creatorAmountCents, row.original.currency)}
      </div>
    ),
    meta: { label: "Creator amount" },
  },
  {
    id: "invoiceStatus",
    accessorFn: (row) => row.invoice?.statusKey ?? "draft",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Invoice Status" />
    ),
    cell: ({ row }) => {
      const display = projectInvoiceForDisplay({
        status: row.original.invoice?.statusKey ?? null,
        amountDueCents: row.original.invoice?.amountDueCents ?? 0,
        amountPaidCents: row.original.invoice?.amountPaidCents ?? 0,
        currency: row.original.currency,
        paidAt: row.original.invoice?.paidAt ?? null,
        campaignTotalCents: row.original.campaign.totalCents,
      });
      return <StatusBadge status={display.statusKey} />;
    },
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      label: "Invoice Status",
      variant: "multiSelect",
      options: [
        { label: "Draft", value: "draft" },
        { label: "Open", value: "open" },
        { label: "Paid", value: "paid" },
        { label: "Void", value: "void" },
        { label: "Uncollectible", value: "uncollectible" },
      ],
    },
    enableColumnFilter: true,
  },
  {
    id: "payoutStatus",
    accessorFn: (row) => payoutStatusFromRow(row),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Payout Status" />
    ),
    cell: ({ row }) => (
      <StatusBadge status={payoutStatusFromRow(row.original)} />
    ),
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      label: "Payout Status",
      variant: "multiSelect",
      options: [
        { label: "Released", value: "released" },
        { label: "Pending", value: "pending" },
        { label: "Awaiting Payment", value: "awaiting_payment" },
      ],
    },
    enableColumnFilter: true,
  },
  {
    id: "releasedAt",
    accessorFn: (row) => row.payout.transferCreatedAt ?? new Date(0),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Released at" />
    ),
    cell: ({ row }) => {
      const at = row.original.payout.transferCreatedAt;
      if (!at) return <span className="text-muted-foreground">—</span>;
      return <div className="text-muted-foreground">{formatDate(at)}</div>;
    },
    meta: { label: "Released at" },
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const r = row.original;
      const gate = releasablePayoutGate({
        payout: { stripeTransferId: r.payout.stripeTransferId },
        invoice: r.invoice
          ? { stripeInvoiceStatus: r.invoice.statusKey }
          : null,
        campaign: { status: r.campaign.status },
        lineItem: { amount: r.lineItemAmountCents },
      });
      if (r.payout.stripeTransferId) return null;
      // The data-table's row-click handler ignores clicks landing on a
      // `<button>`, so no extra stopPropagation wrapper is needed.
      const button = (
        <ReleaseSinglePayoutButton
          payoutId={r.id}
          creatorName={r.creator?.name ?? "creator"}
          amountFormatted={formatCurrency(r.creatorAmountCents, r.currency)}
          disabled={!gate.allowed}
        />
      );
      if (gate.allowed) return button;
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>{button}</span>
          </TooltipTrigger>
          <TooltipContent>{gate.reason}</TooltipContent>
        </Tooltip>
      );
    },
    enableSorting: false,
    enableHiding: false,
  },
];

// Kept for backwards compatibility with the legacy data-table import path.
// Will be removed when no consumer references it.
export type PayoutRow = AdminPayoutRow;
