"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { ExternalLink, MoreHorizontal, Text } from "lucide-react";
import Link from "next/link";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { EnrichedInvoice } from "@/features/invoices/db";

function statusVariant(
  status: string,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "paid":
      return "default";
    case "open":
      return "secondary";
    case "void":
    case "uncollectible":
      return "destructive";
    default:
      return "outline";
  }
}

function formatCurrency(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

function getPayoutStatus(invoice: EnrichedInvoice) {
  if (invoice.stripeTransferId) return "Released";
  if (invoice.status === "paid") return "Pending";
  return "Waiting";
}

function payoutStatusVariant(
  status: string,
): "default" | "secondary" | "outline" {
  switch (status) {
    case "Released":
      return "default";
    case "Pending":
      return "secondary";
    default:
      return "outline";
  }
}

export const columns: ColumnDef<EnrichedInvoice>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <div>
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all"
        />
      </div>
    ),
    cell: ({ row }) => (
      <div>
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select row"
        />
      </div>
    ),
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
    accessorFn: (row) => row.creator.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => <div>{row.original.creator.name}</div>,
    meta: {
      label: "Creator",
    },
  },
  {
    id: "campaign",
    accessorFn: (row) => row.campaign?.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Campaign" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {row.original.campaign?.name || "-"}
      </div>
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
      <div className="font-medium">
        {formatCurrency(row.original.amountPaid, row.original.currency)}
      </div>
    ),
    meta: {
      label: "Amount",
    },
  },
  {
    id: "platformFee",
    accessorFn: (row) =>
      Math.round(row.amountPaid * (row.platformFeeRate / 100)),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Platform Fee" />
    ),
    cell: ({ row }) => {
      const fee = Math.round(
        row.original.amountPaid * (row.original.platformFeeRate / 100),
      );
      return (
        <div className="text-muted-foreground">
          {formatCurrency(fee, row.original.currency)}
        </div>
      );
    },
    meta: {
      label: "Platform Fee",
    },
  },
  {
    id: "creatorAmount",
    accessorFn: (row) => {
      const fee = Math.round(row.amountPaid * (row.platformFeeRate / 100));
      return row.amountPaid - fee;
    },
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator Amount" />
    ),
    cell: ({ row }) => {
      const fee = Math.round(
        row.original.amountPaid * (row.original.platformFeeRate / 100),
      );
      const creatorAmount = row.original.amountPaid - fee;
      return (
        <div className="font-medium">
          {formatCurrency(creatorAmount, row.original.currency)}
        </div>
      );
    },
    meta: {
      label: "Creator Amount",
    },
  },
  {
    id: "status",
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Invoice Status" />
    ),
    cell: ({ row }) => (
      <Badge
        variant={statusVariant(row.original.status)}
        className="capitalize"
      >
        {row.original.status}
      </Badge>
    ),
    meta: {
      label: "Invoice Status",
      variant: "select",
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
      return (
        <Badge variant={payoutStatusVariant(status)}>{status}</Badge>
      );
    },
    meta: {
      label: "Payout Status",
      variant: "select",
      options: [
        { label: "Released", value: "Released" },
        { label: "Pending", value: "Pending" },
        { label: "Waiting", value: "Waiting" },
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
      if (!row.original.paidAt) return <span className="text-muted-foreground">-</span>;
      return (
        <div className="text-muted-foreground">
          {format(new Date(row.original.paidAt), "MMM d, yyyy")}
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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-8 w-8 p-0">
              <span className="sr-only">Open menu</span>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href={`/admin/invoices/${invoice.id}`}>View details</Link>
            </DropdownMenuItem>
            {invoice.hostedInvoiceUrl && (
              <DropdownMenuItem asChild>
                <a
                  href={invoice.hostedInvoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Stripe invoice <ExternalLink className="ml-1.5 h-3 w-3" />
                </a>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    },
    enableSorting: false,
    enableHiding: false,
  },
];
