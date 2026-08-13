"use client";

import type { Column, ColumnDef } from "@tanstack/react-table";
import { Plus, Text } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { AdminDeleteOrgCell } from "@/features/admins/components/admin-delete-org-cell";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { useDataTable } from "@/hooks/use-data-table";
import { formatDate } from "@/lib/format";

export type CreatorRow = {
  id: string;
  name: string;
  createdAt: Date | string;
  currency: string;
  taxCountry: string | null;
  totalCampaigns: number;
  channels: string[];
  stripeVerified: boolean;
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

function countryFlag(iso: string) {
  if (iso.length !== 2) return "";
  const codePoints = iso
    .toUpperCase()
    .split("")
    .map((c) => 127397 + c.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

const creatorColumns: ColumnDef<CreatorRow>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => <div className="font-medium">{row.original.name}</div>,
    meta: {
      label: "Name",
      placeholder: "Search creators...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "channels",
    accessorFn: (row) => row.channels.join(","),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Channels" />
    ),
    cell: ({ row }) => {
      const channels = row.original.channels;
      if (channels.length === 0) {
        return <div className="text-muted-foreground">-</div>;
      }
      return (
        <div className="flex items-center gap-1.5">
          {channels.map((p) => (
            <PlatformIcon key={p} platform={p as ChannelPlatform} size={16} />
          ))}
        </div>
      );
    },
    enableSorting: false,
    meta: { label: "Channels" },
    size: 120,
  },
  {
    id: "country",
    accessorKey: "taxCountry",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Country" />
    ),
    cell: ({ row }) => {
      const country = row.original.taxCountry;
      if (!country) {
        return <div className="text-muted-foreground tabular-nums">-</div>;
      }
      return (
        <div className="tabular-nums">
          <span aria-hidden>{countryFlag(country)}</span>{" "}
          <span>{country.toUpperCase()}</span>
        </div>
      );
    },
    meta: { label: "Country" },
    size: 110,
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
    id: "stripeVerified",
    accessorKey: "stripeVerified",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Stripe Account" />
    ),
    cell: ({ row }) => (
      <StatusBadge
        status={row.original.stripeVerified ? "verified" : "unverified"}
      />
    ),
    meta: { label: "Stripe Account" },
    size: 150,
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
    cell: ({ row }) => (
      <div
        className={
          row.original.totalCampaigns === 0
            ? "text-right text-muted-foreground tabular-nums"
            : "text-right tabular-nums"
        }
      >
        {row.original.totalCampaigns}
      </div>
    ),
    meta: { label: "Campaigns" },
    size: 120,
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <AdminDeleteOrgCell
        id={row.original.id}
        name={row.original.name}
        type="creator"
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 56,
  },
];

export function CreatorsDataTable({ data }: { data: CreatorRow[] }) {
  const router = useRouter();
  const { table } = useDataTable({
    data,
    columns: creatorColumns,
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/creators/${row.original.id}`)}
    >
      <DataTableToolbar table={table}>
        <Button size="sm" asChild>
          <Link href="/admin/creators/new">
            <Plus data-icon="inline-start" />
            Add creator
          </Link>
        </Button>
      </DataTableToolbar>
    </DataTable>
  );
}
