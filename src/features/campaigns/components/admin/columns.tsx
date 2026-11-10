"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Archive, Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { CampaignRowMenu } from "@/features/campaigns/components/admin/campaign-row-menu";
import {
  ARCHIVED_FILTER_VALUE,
  matchesCampaignStatusFilter,
  STATUS_COLUMN_ID,
} from "@/features/campaigns/components/admin/campaign-status-filter";
import { CreatorsCell } from "@/features/campaigns/components/admin/creators-cell";
import {
  WAITING_ON_OPTIONS,
  WAITING_ON_PRIORITY,
  WaitingOnCell,
} from "@/features/campaigns/components/admin/waiting-on-cell";
import type { CampaignStatus } from "@/features/campaigns/status";
import type { WaitingOn } from "@/features/campaigns/waiting-on";

export type CampaignRow = {
  id: string;
  name: string;
  status: CampaignStatus;
  brandId: string;
  brandName: string | null;
  creatorNames: string[];
  waitingOn: WaitingOn;
  lastActivity: Date | null;
  createdAt: Date;
  totalCents: number;
  currency: string;
  archived: boolean;
};

const CAMPAIGN_STATUS_PRIORITY: Record<CampaignStatus, number> = {
  draft: 0,
  active: 1,
  completed: 2,
  cancelled: 3,
};

export const columns: ColumnDef<CampaignRow>[] = [
  {
    id: "name",
    accessorFn: (row) => `${row.name} ${row.creatorNames.join(" ")}`,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => (
      <div className="truncate font-medium">{row.original.name}</div>
    ),
    meta: {
      label: "Name",
      placeholder: "Search campaigns...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
    size: 190,
  },
  {
    id: "waitingOn",
    accessorFn: (row) => row.waitingOn?.kind,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Next up" />
    ),
    cell: ({ row }) => <WaitingOnCell value={row.original.waitingOn} />,
    sortingFn: (a, b) => {
      const aKind = a.original.waitingOn?.kind;
      const bKind = b.original.waitingOn?.kind;
      if (!aKind || !bKind) return 0;
      const priorityDiff =
        WAITING_ON_PRIORITY[aKind] - WAITING_ON_PRIORITY[bKind];
      if (priorityDiff !== 0) return priorityDiff;
      const aTime = a.original.lastActivity?.getTime() ?? 0;
      const bTime = b.original.lastActivity?.getTime() ?? 0;
      return bTime - aTime;
    },
    sortUndefined: "last",
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      label: "Next up",
      variant: "multiSelect",
      options: WAITING_ON_OPTIONS,
    },
    enableColumnFilter: true,
    size: 190,
  },
  {
    id: STATUS_COLUMN_ID,
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => (
      <div className="flex flex-wrap items-center gap-1">
        <StatusBadge status={row.original.status} />
        {row.original.archived && <Badge variant="secondary">Archived</Badge>}
      </div>
    ),
    sortingFn: (a, b) =>
      CAMPAIGN_STATUS_PRIORITY[a.original.status] -
      CAMPAIGN_STATUS_PRIORITY[b.original.status],
    filterFn: (row, _id, value: string[]) =>
      matchesCampaignStatusFilter(row.original, value),
    meta: {
      label: "Status",
      variant: "multiSelect",
      options: [
        { label: "Draft", value: "draft" },
        { label: "Active", value: "active" },
        { label: "Completed", value: "completed" },
        { label: "Cancelled", value: "cancelled" },
        { label: "Archived", value: ARCHIVED_FILTER_VALUE, icon: Archive },
      ],
    },
    enableColumnFilter: true,
    size: 110,
  },
  {
    id: "brand",
    accessorKey: "brandName",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Brand" />
    ),
    cell: ({ row }) => (
      <div className="truncate text-muted-foreground">
        {row.original.brandName}
      </div>
    ),
    meta: { label: "Brand" },
    size: 160,
  },
  {
    id: "creators",
    accessorFn: (row) => row.creatorNames.join(", "),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creators" />
    ),
    cell: ({ row }) => <CreatorsCell names={row.original.creatorNames} />,
    enableSorting: false,
    meta: { label: "Creators" },
    size: 150,
  },
  {
    id: "lastActivity",
    accessorFn: (row) => row.lastActivity ?? new Date(0),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Last activity" />
    ),
    cell: ({ row }) => <DateCell date={row.original.lastActivity} />,
    meta: { label: "Last activity" },
    size: 120,
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Created" />
    ),
    cell: ({ row }) => <DateCell date={row.original.createdAt} />,
    meta: { label: "Created" },
    size: 120,
  },
  {
    id: "total",
    accessorKey: "totalCents",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Total" align="right" />
    ),
    cell: ({ row }) => (
      <MoneyCell
        amountCents={row.original.totalCents}
        currency={row.original.currency}
      />
    ),
    meta: { label: "Total" },
    size: 120,
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <CampaignRowMenu
        campaignId={row.original.id}
        brandId={row.original.brandId}
        campaignName={row.original.name}
        isDraft={row.original.status === "draft"}
        archived={row.original.archived}
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 56,
  },
];
