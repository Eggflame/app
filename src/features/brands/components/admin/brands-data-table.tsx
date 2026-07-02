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

const centerHeader = (label: string) =>
  function CenteredHeader<T>({ column }: { column: Column<T, unknown> }) {
    return (
      <div className="flex justify-center">
        <DataTableColumnHeader column={column} label={label} />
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
    header: centerHeader("Currency"),
    cell: ({ row }) => (
      <div className="text-center tabular-nums">
        <span className="text-muted-foreground">
          {currencySymbol(row.original.currency)}
        </span>{" "}
        <span>{row.original.currency}</span>
      </div>
    ),
    meta: { label: "Currency" },
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: centerHeader("Joined"),
    cell: ({ row }) => (
      <div className="text-center text-muted-foreground">
        {formatDate(row.original.createdAt)}
      </div>
    ),
    meta: { label: "Joined" },
  },
  {
    id: "campaigns",
    accessorKey: "totalCampaigns",
    header: centerHeader("Campaigns"),
    cell: ({ row }) => {
      const { totalCampaigns } = row.original;
      return (
        <div
          className={
            totalCampaigns === 0
              ? "text-center text-muted-foreground tabular-nums"
              : "text-center tabular-nums"
          }
        >
          {totalCampaigns}
        </div>
      );
    },
    meta: { label: "Campaigns" },
  },
  {
    id: "unpaid",
    accessorKey: "unpaidCents",
    header: centerHeader("Unpaid"),
    cell: ({ row }) => {
      const { unpaidCents, currency } = row.original;
      if (unpaidCents <= 0) {
        return (
          <div className="text-center text-muted-foreground tabular-nums">
            -
          </div>
        );
      }
      return (
        <div className="text-center tabular-nums">
          {formatCurrency(unpaidCents, currency)}
        </div>
      );
    },
    meta: { label: "Unpaid" },
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <AdminDeleteOrgCell id={row.original.id} name={row.original.name} />
    ),
    enableSorting: false,
    enableHiding: false,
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
