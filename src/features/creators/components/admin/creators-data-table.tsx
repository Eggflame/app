"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Text } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ActiveCampaignsCell } from "@/components/shared/active-campaigns-cell";
import { DateCell } from "@/components/shared/date-cell";
import { Placeholder } from "@/components/shared/placeholder";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { RegionCell } from "@/components/shared/region-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { AdminDeleteOrgCell } from "@/features/admins/components/admin-delete-org-cell";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { useDataTable } from "@/hooks/use-data-table";

export type CreatorRow = {
  id: string;
  name: string;
  createdAt: Date | string;
  currency: string;
  taxCountry: string | null;
  channels: string[];
  stripeVerified: boolean;
  payoutMode: string;
  activeCampaignCount: number;
  lastActivity: Date | null;
};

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
    size: 260,
  },
  {
    id: "channels",
    accessorFn: (row) => row.channels.join(","),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Channels" align="center" />
    ),
    cell: ({ row }) => {
      const channels = row.original.channels;
      if (channels.length === 0) {
        return (
          <div className="flex justify-center">
            <Placeholder tone="muted" />
          </div>
        );
      }
      return (
        <div className="flex items-center justify-center gap-1.5">
          {channels.map((p) => (
            <PlatformIcon key={p} platform={p as ChannelPlatform} size={16} />
          ))}
        </div>
      );
    },
    enableSorting: false,
    meta: { label: "Channels" },
    size: 110,
  },
  {
    id: "region",
    accessorFn: (row) => `${row.taxCountry ?? ""} ${row.currency}`,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Region" />
    ),
    cell: ({ row }) => (
      <RegionCell
        country={row.original.taxCountry}
        currency={row.original.currency}
      />
    ),
    meta: { label: "Region" },
    size: 120,
  },
  {
    id: "stripeVerified",
    accessorKey: "stripeVerified",
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        label="Stripe Connect"
        align="center"
      />
    ),
    cell: ({ row }) => (
      <div className="flex justify-center">
        <StatusBadge
          status={row.original.stripeVerified ? "verified" : "unverified"}
        />
      </div>
    ),
    meta: { label: "Stripe Connect" },
    size: 130,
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
    id: "campaigns",
    accessorKey: "activeCampaignCount",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Campaigns" />
    ),
    cell: ({ row }) => (
      <ActiveCampaignsCell count={row.original.activeCampaignCount} />
    ),
    meta: { label: "Campaigns" },
    size: 120,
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
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Joined" />
    ),
    cell: ({ row }) => <DateCell date={row.original.createdAt} />,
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
      sorting: [{ id: "lastActivity", desc: true }],
      columnVisibility: { payoutMode: false, createdAt: false },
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
