"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { formatCurrency, formatDate } from "@/lib/format";

export type PayoutRow = EnrichedInvoice & {
  payout: {
    id: string;
    stripeTransferId: string | null;
  } | null;
  creator: { id: string; name: string } | null;
};

function getPayoutStatus(row: PayoutRow) {
  if (row.payout?.stripeTransferId) return "released";
  if (row.status === "paid") return "pending";
  return "awaiting_payment";
}

export const columns: ColumnDef<PayoutRow>[] = [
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
    accessorFn: (row) => row.creator?.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {row.original.creator?.name ?? "—"}
      </div>
    ),
    meta: {
      label: "Creator",
    },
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
  },
  {
    id: "amount",
    accessorKey: "amountPaid",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" />
    ),
    cell: ({ row }) => (
      <div className="font-mono tabular-nums">
        {formatCurrency(row.original.amountPaid, row.original.currency)}
      </div>
    ),
    meta: {
      label: "Amount",
    },
  },
  {
    id: "status",
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Invoice Status" />
    ),
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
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
    accessorFn: (row) => getPayoutStatus(row),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Payout Status" />
    ),
    cell: ({ row }) => {
      const status = getPayoutStatus(row.original);
      return <StatusBadge status={status} />;
    },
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
    id: "paidAt",
    accessorKey: "paidAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Paid Date" />
    ),
    cell: ({ row }) => {
      if (!row.original.paidAt)
        return <span className="text-muted-foreground">-</span>;
      return (
        <div className="text-muted-foreground">
          {formatDate(row.original.paidAt)}
        </div>
      );
    },
    meta: {
      label: "Paid Date",
    },
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const invoice = row.original;

      return (
        <div className="flex items-center gap-1.5">
          {invoice.hostedInvoiceUrl && (
            <Button variant="ghost" size="sm" asChild>
              <a
                href={invoice.hostedInvoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                Stripe <ExternalLink className="ml-1.5 h-3 w-3" />
              </a>
            </Button>
          )}
        </div>
      );
    },
    enableSorting: false,
    enableHiding: false,
  },
];
