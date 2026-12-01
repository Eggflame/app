"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import type { EnrichedInvoice } from "@/features/invoices/db";
import { invoiceListAmountCents } from "@/features/invoices/outstanding";

const INVOICE_STATUS_PRIORITY: Record<string, number> = {
  draft: 0,
  open: 1,
  uncollectible: 2,
  paid: 3,
  void: 4,
};

export const columns: ColumnDef<EnrichedInvoice>[] = [
  {
    id: "campaign",
    accessorFn: (row) => `${row.campaign.name} ${row.brand.name}`,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Campaign" />
    ),
    cell: ({ row }) => (
      <IdentityCell
        primary={row.original.campaign.name}
        secondary={row.original.brand.name}
      />
    ),
    meta: {
      label: "Campaign",
    },
    enableGlobalFilter: true,
    minSize: 240,
  },
  {
    id: "status",
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => (
      <StatusBadge status={row.original.status} kind="invoice" />
    ),
    sortingFn: (a, b) => {
      const ap = INVOICE_STATUS_PRIORITY[a.original.status] ?? 99;
      const bp = INVOICE_STATUS_PRIORITY[b.original.status] ?? 99;
      return ap - bp;
    },
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      mobileSize: 120,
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
    size: 140,
  },
  {
    id: "dueDate",
    accessorFn: (row) => row.dueDate?.getTime(),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Due" />
    ),
    cell: ({ row }) => <DateCell date={row.original.dueDate} />,
    sortUndefined: "last",
    meta: {
      hideOnMobile: true,
      label: "Due",
    },
    size: 130,
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Created" />
    ),
    cell: ({ row }) => <DateCell date={row.original.createdAt} />,
    meta: {
      hideOnMobile: true,
      label: "Created",
    },
    size: 130,
  },
  {
    id: "amountDue",
    accessorKey: "amountDue",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Amount" align="right" />
    ),
    cell: ({ row, table }) => (
      <MoneyCell
        amountCents={invoiceListAmountCents(row.original)}
        currency={row.original.currency}
        showCurrencyCode={table.options.meta?.showCurrencyCode}
      />
    ),
    meta: {
      mobileSize: 112,
      label: "Amount",
    },
    size: 140,
  },
];
