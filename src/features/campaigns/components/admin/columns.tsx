"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { CampaignRowMenu } from "@/features/campaigns/components/admin/campaign-row-menu";
import type { Campaign } from "@/generated/prisma/client";

const CAMPAIGN_STATUS_PRIORITY: Record<string, number> = {
  draft: 0,
  active: 1,
  completed: 2,
  cancelled: 3,
};

export type CampaignWithRelations = Campaign & {
  brand: { organization: { name: string } } | null;
};

export const columns: ColumnDef<CampaignWithRelations>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => <div className="font-medium">{row.original.name}</div>,
    meta: {
      label: "Name",
      placeholder: "Search campaigns...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "status",
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
    sortingFn: (a, b) => {
      const ap = CAMPAIGN_STATUS_PRIORITY[a.original.status] ?? 99;
      const bp = CAMPAIGN_STATUS_PRIORITY[b.original.status] ?? 99;
      return ap - bp;
    },
    filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
    meta: {
      label: "Status",
      variant: "multiSelect",
      options: [
        { label: "Draft", value: "draft" },
        { label: "Active", value: "active" },
        { label: "Completed", value: "completed" },
        { label: "Cancelled", value: "cancelled" },
      ],
    },
    enableColumnFilter: true,
    size: 120,
  },
  {
    id: "brand",
    accessorFn: (row) => row.brand?.organization.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Brand" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {row.original.brand?.organization.name}
      </div>
    ),
    meta: {
      label: "Brand",
    },
    size: 200,
  },
  {
    id: "createdAt",
    accessorKey: "createdAt",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Created" />
    ),
    cell: ({ row }) => <DateCell date={row.original.createdAt} />,
    meta: {
      label: "Created",
    },
    size: 130,
  },
  {
    id: "actions",
    cell: ({ row }) => (
      <CampaignRowMenu
        campaignId={row.original.id}
        brandId={row.original.brandId}
        campaignName={row.original.name}
        isDraft={row.original.status === "draft"}
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 56,
  },
];
