"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { Text } from "lucide-react";
import Link from "next/link";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Checkbox } from "@/components/ui/checkbox";

interface Campaign {
  id: string;
  name: string;
  status: string;
  createdAt: Date | string;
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
      id: "select",
      header: ({ table }) => (
        <div>
          <Checkbox
            checked={
              table.getIsAllPageRowsSelected() ||
              (table.getIsSomePageRowsSelected() && "indeterminate")
            }
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
            aria-label="Select all"
          />
        </div>
      ),
      cell: ({ row }) => (
        <div>
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label="Select row"
          />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
      size: 32,
    },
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
            row.lineItems
              ?.map((li) => li.creator?.name)
              .filter(Boolean) as string[],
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
            row.original.lineItems
              ?.map((li) => li.creator?.name)
              .filter(Boolean) as string[],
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
      meta: {
        label: "Status",
        variant: "select",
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
        <DataTableColumnHeader
          column={column}
          label="Created"
          className="justify-end"
        />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-right block">
          {format(new Date(row.original.createdAt), "MMM d, yyyy")}
        </span>
      ),
    },
  ];
}
