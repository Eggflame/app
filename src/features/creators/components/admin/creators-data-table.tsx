"use client";

import type { Column, ColumnDef } from "@tanstack/react-table";
import { Plus, Text } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { MoneyCell } from "@/components/shared/money-cell";
import { Placeholder } from "@/components/shared/placeholder";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { getCurrencySymbol } from "@/config/currencies";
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
  channels: string[];
  stripeVerified: boolean;
  payoutMode: string;
  owedCents: number;
  owedCurrency: string;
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
        return (
          <div className="pl-0.5">
            <Placeholder tone="muted" />
          </div>
        );
      }
      return (
        <div className="flex items-center gap-1.5 pl-0.5">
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
          {getCurrencySymbol(row.original.currency)}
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
    id: "payoutMode",
    accessorKey: "payoutMode",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Payout mode" />
    ),
    cell: ({ row }) => (
      <span className="text-muted-foreground capitalize">
        {row.original.payoutMode}
      </span>
    ),
    meta: { label: "Payout mode" },
    size: 120,
  },
  {
    id: "owedCents",
    accessorKey: "owedCents",
    header: rightHeader("Owed"),
    cell: ({ row }) => (
      <MoneyCell
        amountCents={row.original.owedCents}
        currency={row.original.owedCurrency}
      />
    ),
    meta: { label: "Owed" },
    size: 120,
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
      sorting: [{ id: "owedCents", desc: true }],
      columnVisibility: { country: false, currency: false, createdAt: false },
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
