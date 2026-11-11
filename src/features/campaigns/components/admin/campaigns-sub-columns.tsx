"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Text } from "lucide-react";
import Link from "next/link";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  ARCHIVED_DISPLAY_STATUS,
  campaignDisplayStatus,
} from "@/features/campaigns/display-status";
import { formatDate } from "@/lib/format";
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
  lineItems?: { creator: { name: string } | null }[];
};

export function createColumns(
  relatedLabel: "Brand" | "Creator",
): ColumnDef<CampaignRow>[] {
  return [
    {
      id: "name",
      accessorKey: "name",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Name" />
      ),
      cell: ({ row }) => (
        <Link
          href={`/admin/campaigns/${row.original.id}`}
          className="font-medium hover:underline"
        >
          {row.original.name}
        </Link>
      ),
      meta: {
        label: "Name",
        placeholder: "Search campaigns...",
        variant: "text",
        icon: Text,
      },
      enableColumnFilter: true,
    },
    {
      id: "related",
      accessorFn: (row) => {
        if (relatedLabel === "Brand") return row.brand?.name;
        const names = [
          ...new Set(
            row.lineItems?.flatMap((li) =>
              li.creator?.name ? [li.creator.name] : [],
            ) ?? [],
          ),
        ];
        return names.join(", ");
      },
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          label={relatedLabel === "Creator" ? "Creators" : relatedLabel}
        />
      ),
      cell: ({ row }) => {
        if (relatedLabel === "Brand") {
          return (
            <span className="text-muted-foreground">
              {row.original.brand?.name || "—"}
            </span>
          );
        }
        const names = [
          ...new Set(
            row.original.lineItems?.flatMap((li) =>
              li.creator?.name ? [li.creator.name] : [],
            ) ?? [],
          ),
        ];
        if (names.length === 0)
          return <span className="text-muted-foreground">—</span>;
        return (
          <span className="text-muted-foreground">{names.join(", ")}</span>
        );
      },
    },
    {
      id: "status",
      accessorFn: campaignDisplayStatus,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" />
      ),
      cell: ({ row }) => (
        <StatusBadge status={campaignDisplayStatus(row.original)} />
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
    },
    {
      id: "createdAt",
      accessorKey: "createdAt",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Created" align="right" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-right block">
          {formatDate(row.original.createdAt)}
        </span>
      ),
    },
  ];
}
