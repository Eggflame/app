"use client";

import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { MoneyCell } from "@/components/shared/money-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { CampaignRowMenu } from "@/features/campaigns/components/admin/campaign-row-menu";
import {
  matchesCampaignStatusFilter,
  STATUS_COLUMN_ID,
} from "@/features/campaigns/components/admin/campaign-status-filter";
import { CreatorsCell } from "@/features/campaigns/components/admin/creators-cell";
import {
  WAITING_ON_OPTIONS,
  WAITING_ON_PRIORITY,
  WaitingOnCell,
} from "@/features/campaigns/components/admin/waiting-on-cell";
import {
  ARCHIVED_DISPLAY_STATUS,
  campaignDisplayStatus,
} from "@/features/campaigns/display-status";
import type { CampaignStatus } from "@/features/campaigns/status";
import type { TableCreator } from "@/features/campaigns/table-creators";
import type { WaitingOn } from "@/features/campaigns/waiting-on";
import type { ColumnDef } from "@/lib/table-features";

export type CampaignRow = {
  id: string;
  name: string;
  status: CampaignStatus;
  brandId: string;
  brandName: string | null;
  creators: TableCreator[];
  waitingOn: WaitingOn;
  lastActivity: Date | null;
  createdAt: Date;
  totalCents: number;
  currency: string;
  archived: boolean;
};

const CAMPAIGN_STATUS_PRIORITY: Record<
  CampaignStatus | typeof ARCHIVED_DISPLAY_STATUS,
  number
> = {
  draft: 0,
  active: 1,
  completed: 2,
  cancelled: 3,
  [ARCHIVED_DISPLAY_STATUS]: 4,
};

function creatorNames(row: CampaignRow): string[] {
  return row.creators.map((creator) => creator.name);
}

export const columns: ColumnDef<CampaignRow>[] = [
  {
    id: "name",
    accessorFn: (row) =>
      `${row.name} ${row.brandName ?? ""} ${creatorNames(row).join(" ")}`,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Campaign" />
    ),
    cell: ({ row }) => (
      <IdentityCell
        primary={row.original.name}
        secondary={row.original.brandName}
      />
    ),
    meta: {
      label: "Campaign",
      placeholder: "Search campaigns...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
    minSize: 220,
  },
  {
    id: STATUS_COLUMN_ID,
    accessorFn: campaignDisplayStatus,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => (
      <StatusBadge
        status={campaignDisplayStatus(row.original)}
        kind="campaign"
      />
    ),
    sortFn: (a, b) =>
      CAMPAIGN_STATUS_PRIORITY[campaignDisplayStatus(a.original)] -
      CAMPAIGN_STATUS_PRIORITY[campaignDisplayStatus(b.original)],
    filterFn: (row, _id, value: string[]) =>
      matchesCampaignStatusFilter(row.original, value),
    meta: {
      mobileSize: 108,
      label: "Status",
      variant: "multiSelect",
      options: [
        { label: "Draft", value: "draft" },
        { label: "Active", value: "active" },
        { label: "Completed", value: "completed" },
        { label: "Cancelled", value: "cancelled" },
        { label: "Archived", value: ARCHIVED_DISPLAY_STATUS },
      ],
    },
    enableColumnFilter: true,
    size: 124,
  },
  {
    id: "waitingOn",
    accessorFn: (row) => row.waitingOn?.kind,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Next up" />
    ),
    cell: ({ row }) => <WaitingOnCell value={row.original.waitingOn} />,
    sortFn: (a, b) => {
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
      hideOnMobile: true,
      label: "Next up",
      variant: "multiSelect",
      options: WAITING_ON_OPTIONS,
    },
    enableColumnFilter: true,
    size: 210,
  },
  {
    id: "creators",
    accessorFn: (row) => creatorNames(row).join(", "),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creators" />
    ),
    cell: ({ row }) => <CreatorsCell creators={row.original.creators} />,
    enableSorting: false,
    meta: { label: "Creators", hideOnMobile: true },
    size: 148,
  },
  {
    id: "lastActivity",
    accessorFn: (row) => row.lastActivity ?? new Date(0),
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Last activity" />
    ),
    cell: ({ row }) => <DateCell date={row.original.lastActivity} />,
    meta: { label: "Last activity", hideOnMobile: true },
    size: 124,
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Created" />
    ),
    cell: ({ row }) => <DateCell date={row.original.createdAt} />,
    meta: { label: "Created", hideOnMobile: true },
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
    meta: { label: "Total", mobileSize: 120 },
    size: 136,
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
    meta: { hideOnMobile: true },
  },
];
