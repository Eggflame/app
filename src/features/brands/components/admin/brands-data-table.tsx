"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Text } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { DateCell } from "@/components/shared/date-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getCurrencySymbol } from "@/config/currencies";
import { AdminDeleteOrgCell } from "@/features/admins/components/admin-delete-org-cell";
import { useDataTable } from "@/hooks/use-data-table";
import { formatDate } from "@/lib/format";

export type BrandRow = {
  id: string;
  name: string;
  createdAt: Date | string;
  currency: string;
  billingActive: boolean;
  openInvoiceCount: number;
  outstandingCents: number;
  lastActivity: Date | null;
};

const brandColumns: ColumnDef<BrandRow>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => <div className="font-medium">{row.original.name}</div>,
    meta: {
      label: "Name",
      placeholder: "Search brands...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "currency",
    accessorKey: "currency",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Currency" />
    ),
    cell: ({ row }) => (
      <div className="tabular-nums">
        <span className="text-muted-foreground">
          {getCurrencySymbol(row.original.currency)}
        </span>{" "}
        <span>{row.original.currency}</span>
      </div>
    ),
    meta: { label: "Currency" },
    size: 110,
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Joined" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {formatDate(row.original.createdAt)}
      </div>
    ),
    meta: { label: "Joined" },
    size: 130,
  },
  {
    id: "outstanding",
    accessorKey: "outstandingCents",
    header: ({ column }) => (
      <div className="flex justify-end">
        <DataTableColumnHeader
          column={column}
          label="Outstanding"
          className="ml-0 -mr-1.5"
        />
      </div>
    ),
    cell: ({ row }) => {
      const { outstandingCents, openInvoiceCount, currency } = row.original;
      const money = (
        <MoneyCell amountCents={outstandingCents} currency={currency} />
      );
      if (openInvoiceCount === 0) return money;
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <div>{money}</div>
          </TooltipTrigger>
          <TooltipContent>
            {openInvoiceCount} open invoice{openInvoiceCount === 1 ? "" : "s"}
          </TooltipContent>
        </Tooltip>
      );
    },
    meta: { label: "Outstanding" },
    size: 140,
  },
  {
    id: "billing",
    accessorKey: "billingActive",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Billing" />
    ),
    cell: ({ row }) => (
      <StatusBadge
        status={row.original.billingActive ? "set_up" : "not_set_up"}
      />
    ),
    meta: { label: "Billing" },
    size: 130,
  },
  {
    id: "lastActivity",
    accessorFn: (row) => row.lastActivity ?? new Date(0),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Last activity" />
    ),
    cell: ({ row }) => <DateCell date={row.original.lastActivity} />,
    meta: { label: "Last activity" },
    size: 140,
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <AdminDeleteOrgCell
        id={row.original.id}
        name={row.original.name}
        type="brand"
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 56,
  },
];

export function BrandsDataTable({ data }: { data: BrandRow[] }) {
  const router = useRouter();
  const { table } = useDataTable({
    data,
    columns: brandColumns,
    initialState: {
      sorting: [{ id: "lastActivity", desc: true }],
      columnVisibility: { currency: false, createdAt: false },
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/brands/${row.original.id}`)}
    >
      <DataTableToolbar table={table}>
        <Button size="sm" asChild>
          <Link href="/admin/brands/new">
            <Plus data-icon="inline-start" />
            Add brand
          </Link>
        </Button>
      </DataTableToolbar>
    </DataTable>
  );
}
