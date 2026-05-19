"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Text } from "lucide-react";
import Link from "next/link";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { projectInvoiceForDisplay } from "@/features/invoices/display";
import { formatDate } from "@/lib/format";

export const columns: ColumnDef<EnrichedInvoice>[] = [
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
    id: "description",
    accessorKey: "description",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Description" />
    ),
    cell: ({ row }) => (
      <div className="max-w-[200px] truncate text-muted-foreground">
        {row.original.description || "-"}
      </div>
    ),
    meta: {
      label: "Description",
    },
  },
  {
    id: "amountDue",
    accessorKey: "amountDue",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" />
    ),
    cell: ({ row }) => {
      const display = projectInvoiceForDisplay({
        status: row.original.status,
        amountDueCents: row.original.amountDue,
        amountPaidCents: row.original.amountPaid,
        currency: row.original.currency,
        paidAt: row.original.paidAt,
        campaignTotalCents: row.original.campaign.totalCents,
      });
      return (
        <div className="flex flex-col leading-tight">
          <span
            className={
              display.isMoneyPrimary ? "font-mono tabular-nums" : "font-medium"
            }
          >
            {display.primary}
          </span>
          {display.secondary && (
            <span className="text-xs text-muted-foreground">
              {display.secondary}
            </span>
          )}
        </div>
      );
    },
    meta: {
      label: "Amount",
    },
  },
  {
    id: "status",
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      label: "Status",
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
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Created" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {formatDate(row.original.createdAt)}
      </div>
    ),
    meta: {
      label: "Created",
    },
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const invoice = row.original;
      return (
        invoice.hostedInvoiceUrl && (
          <Button size="sm" variant="outline" asChild>
            <Link
              href={invoice.hostedInvoiceUrl}
              rel="noopener noreferrer"
              target="_blank"
            >
              Stripe invoice <ExternalLink className="ml-1.5 h-3 w-3" />
            </Link>
          </Button>
        )
      );
    },
    enableSorting: false,
    enableHiding: false,
  },
];
