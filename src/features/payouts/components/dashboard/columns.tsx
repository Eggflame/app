"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import type { EnrichedPayout } from "@/features/payouts/db";

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

export const columns: ColumnDef<EnrichedPayout>[] = [
  {
    id: "campaign",
    accessorFn: (row) => row.campaign.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Campaign" />
    ),
    cell: ({ row }) => (
      <div className="font-medium">{row.original.campaign.name}</div>
    ),
    meta: {
      label: "Campaign",
    },
  },
  {
    id: "brand",
    accessorFn: (row) => row.brand.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="From" />
    ),
    cell: ({ row }) => <div>{row.original.brand.name}</div>,
    meta: {
      label: "From",
    },
  },
  {
    id: "creatorAmount",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" />
    ),
    cell: ({ row }) => {
      const payout = row.original;
      if (payout.transfer) {
        return (
          <div className="font-medium">
            {formatCurrency(payout.transfer.amount, payout.transfer.currency)}
          </div>
        );
      }
      return (
        <div className="font-medium text-muted-foreground">
          Pending
        </div>
      );
    },
    meta: {
      label: "Amount",
    },
  },
  {
    id: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => {
      const payout = row.original;

      if (payout.transfer) {
        return <Badge>Completed</Badge>;
      }
      return <Badge variant="info">Pending</Badge>;
    },
    meta: {
      label: "Status",
    },
  },
  {
    id: "date",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Date" />
    ),
    cell: ({ row }) => {
      const payout = row.original;
      if (payout.transfer) {
        return (
          <div className="text-muted-foreground">
            {format(new Date(payout.transfer.created), "MMM d, yyyy")}
          </div>
        );
      }
      return (
        <div className="text-muted-foreground">
          {format(new Date(payout.createdAt), "MMM d, yyyy")}
        </div>
      );
    },
    meta: {
      label: "Date",
    },
  },
];
