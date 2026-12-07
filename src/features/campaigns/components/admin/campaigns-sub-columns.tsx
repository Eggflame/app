"use client";

import { Text } from "lucide-react";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DateCell } from "@/components/shared/date-cell";
import { IdentityCell } from "@/components/shared/identity-cell";
import { StatusBadge } from "@/components/shared/status-badge";
import { TextCell } from "@/components/shared/text-cell";
import { CreatorsCell } from "@/features/campaigns/components/admin/creators-cell";
import {
  ARCHIVED_DISPLAY_STATUS,
  campaignDisplayStatus,
} from "@/features/campaigns/display-status";
import {
  type TableCreator,
  uniqueCreators,
} from "@/features/campaigns/table-creators";
import type { ColumnDef } from "@/lib/table-features";
import { matchesCampaignStatusFilter } from "./campaign-status-filter";

interface Campaign {
  id: string;
  name: string;
  status: string;
  createdAt: Date | string;
  archived: boolean;
}

export type CampaignRow = Campaign & {
  brand?: { name: string } | null;
  lineItems?: { creator: TableCreator | null }[];
};

export function createColumns(
  relatedLabel: "Brand" | "Creator",
): ColumnDef<CampaignRow>[] {
  return [
    {
      id: "name",
      accessorKey: "name",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Campaign" />
      ),
      cell: ({ row }) => <IdentityCell primary={row.original.name} />,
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
      id: "status",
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
          { label: "Archived", value: ARCHIVED_DISPLAY_STATUS },
        ],
      },
      enableColumnFilter: true,
      size: 124,
    },
    {
      id: "related",
      accessorFn: (row) =>
        relatedLabel === "Brand"
          ? row.brand?.name
          : creators(row)
              .map((creator) => creator.name)
              .join(", "),
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          label={relatedLabel === "Creator" ? "Creators" : relatedLabel}
        />
      ),
      cell: ({ row }) =>
        relatedLabel === "Brand" ? (
          <TextCell>{row.original.brand?.name}</TextCell>
        ) : (
          <CreatorsCell creators={creators(row.original)} />
        ),
      size: 220,
      meta: { hideOnMobile: true },
    },
    {
      id: "createdAt",
      accessorKey: "createdAt",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Created" />
      ),
      cell: ({ row }) => <DateCell date={row.original.createdAt} />,
      size: 130,
      meta: { hideOnMobile: true },
    },
  ];
}

function creators(row: CampaignRow): TableCreator[] {
  return uniqueCreators(row.lineItems?.map((li) => li.creator) ?? []);
}
