"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Text } from "lucide-react";
import Link from "next/link";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";

interface Campaign {
  id: string;
  name: string;
  status: string;
  createdAt: Date | string;
  archived?: boolean;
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
        <div className="flex items-center gap-2">
          <Link
            href={`/admin/campaigns/${row.original.id}`}
            className="font-medium hover:underline"
          >
            {row.original.name}
          </Link>
          {row.original.archived && <Badge variant="secondary">Archived</Badge>}
        </div>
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
      accessorKey: "status",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" />
      ),
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
      filterFn: (row, id, value: string[]) => value.includes(row.getValue(id)),
      meta: {
        label: "Status",
        variant: "multiSelect",
        options: [
          { label: "Draft", value: "draft" },
          { label: "Active", value: "active" },
          { label: "Completed", value: "completed" },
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
