"use client";

import type { Column, ColumnDef } from "@tanstack/react-table";
import { Plus, Text } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { AdminDeleteOrgCell } from "@/features/admins/components/admin-delete-org-cell";
import { useDataTable } from "@/hooks/use-data-table";
import { formatCurrency, formatDate } from "@/lib/format";

export type BrandRow = {
  id: string;
  name: string;
  createdAt: Date | string;
  currency: string;
  totalCampaigns: number;
  unpaidCents: number;
};

const rightHeader = (label: string) =>
  function RightHeader<T>({ column }: { column: Column<T, unknown> }) {
    return (
      <div className="flex justify-end">
        <DataTableColumnHeader
          column={column}
          label={label}
          className="ml-0 -mr-1.5"
        />
      </div>
    );
  };

const currencyFormatterCache = new Map<string, Intl.NumberFormat>();

function currencySymbol(currency: string) {
  const upper = currency.toUpperCase();
  try {
    let formatter = currencyFormatterCache.get(upper);
    if (!formatter) {
      formatter = new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: upper,
      });
      currencyFormatterCache.set(upper, formatter);
    }
    const parts = formatter.formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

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
          {currencySymbol(row.original.currency)}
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
    id: "campaigns",
    accessorKey: "totalCampaigns",
    header: rightHeader("Campaigns"),
    cell: ({ row }) => {
      const { totalCampaigns } = row.original;
      return (
        <div
          className={
            totalCampaigns === 0
              ? "text-right text-muted-foreground tabular-nums"
              : "text-right tabular-nums"
          }
        >
          {totalCampaigns}
        </div>
      );
    },
    meta: { label: "Campaigns" },
    size: 120,
  },
  {
    id: "unpaid",
    accessorKey: "unpaidCents",
    header: rightHeader("Unpaid"),
    cell: ({ row }) => {
      const { unpaidCents, currency } = row.original;
      if (unpaidCents <= 0) {
        return (
          <div className="text-right text-muted-foreground tabular-nums">-</div>
        );
      }
      return (
        <div className="text-right tabular-nums">
          {formatCurrency(unpaidCents, currency)}
        </div>
      );
    },
    meta: { label: "Unpaid" },
    size: 120,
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
      sorting: [{ id: "createdAt", desc: true }],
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
