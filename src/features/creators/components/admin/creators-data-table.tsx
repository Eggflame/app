"use client";

import { Text, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ActiveCampaignsCell } from "@/components/shared/active-campaigns-cell";
import { DateCell } from "@/components/shared/date-cell";
import { EmptyState } from "@/components/shared/empty-state";
import { IdentityCell } from "@/components/shared/identity-cell";
import { Placeholder } from "@/components/shared/placeholder";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { RegionCell } from "@/components/shared/region-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { AdminDeleteOrgCell } from "@/features/admins/components/admin-delete-org-cell";
import {
  CREATOR_STAGE_LABELS,
  CREATOR_STAGES,
  type CreatorStage,
} from "@/features/creators/stage";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import type { ColumnDef } from "@/lib/table-features";
import { AddCreatorDialog } from "./add-creator-dialog";

export type CreatorRow = {
  id: string;
  name: string;
  createdAt: Date | string;
  currency: string;
  taxCountry: string | null;
  channels: string[];
  stage: CreatorStage;
  payoutMode: string;
  activeCampaignCount: number;
  deleteBlocker: string | null;
};

export const creatorColumns: ColumnDef<CreatorRow>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => <IdentityCell primary={row.original.name} />,
    meta: {
      label: "Creator",
      placeholder: "Search creators...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
    minSize: 220,
  },
  {
    id: "stage",
    accessorKey: "stage",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Stage" />
    ),
    cell: ({ row }) => (
      <StatusBadge status={row.original.stage} kind="creatorStage" />
    ),
    sortFn: (a, b) =>
      CREATOR_STAGES.indexOf(a.original.stage) -
      CREATOR_STAGES.indexOf(b.original.stage),
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      mobileSize: 108,
      label: "Stage",
      variant: "multiSelect",
      options: CREATOR_STAGES.map((stage) => ({
        label: CREATOR_STAGE_LABELS[stage],
        value: stage,
      })),
    },
    enableColumnFilter: true,
    size: 140,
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
    meta: { label: "Channels", hideOnMobile: true },
    size: 128,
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
    meta: { label: "Region", hideOnMobile: true },
    size: 120,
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
    meta: { label: "Payout mode", hideOnMobile: true },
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
    meta: { label: "Campaigns", hideOnMobile: true },
    size: 120,
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Created" />
    ),
    cell: ({ row }) => <DateCell date={row.original.createdAt} />,
    meta: { label: "Created", hideOnMobile: true },
    size: 130,
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <AdminDeleteOrgCell
        id={row.original.id}
        name={row.original.name}
        type="creator"
        deleteBlocker={row.original.deleteBlocker}
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 56,
    meta: { hideOnMobile: true },
  },
];

export function CreatorsDataTable({ data }: { data: CreatorRow[] }) {
  const router = useRouter();
  const { table } = usePersistedDataTable({
    data,
    columns: creatorColumns,
    storageKey: "admin-table:creators",
    initialState: {
      sorting: [{ id: "name", desc: false }],
      columnVisibility: { payoutMode: false },
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  if (data.length === 0) {
    return (
      <EmptyState
        icon={Users}
        message="No creators yet"
        action={<AddCreatorDialog />}
      />
    );
  }

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/creators/${row.original.id}`)}
    >
      <DataTableToolbar table={table}>
        <AddCreatorDialog />
      </DataTableToolbar>
    </DataTable>
  );
}
