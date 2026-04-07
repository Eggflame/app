"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { Megaphone } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { useDataTable } from "@/hooks/use-data-table";

interface Campaign {
  id: string;
  name: string;
  status: string;
  budget: number | null;
  createdAt: Date | string;
}

type CampaignRow = Campaign & {
  brand?: { name: string } | null;
  creator?: { name: string } | null;
};

interface CampaignsTableProps {
  campaigns: CampaignRow[];
  relatedLabel: "Brand" | "Creator";
}

function createColumns(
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
    },
    {
      id: "related",
      accessorFn: (row) =>
        relatedLabel === "Creator" ? row.creator?.name : row.brand?.name,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label={relatedLabel} />
      ),
      cell: ({ row }) => {
        const related =
          relatedLabel === "Creator"
            ? row.original.creator?.name
            : row.original.brand?.name;
        return <span className="text-muted-foreground">{related || "—"}</span>;
      },
    },
    {
      id: "status",
      accessorKey: "status",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Status" />
      ),
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: "budget",
      accessorKey: "budget",
      header: ({ column }) => (
        <DataTableColumnHeader column={column} label="Budget" />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground font-mono">
          {row.original.budget
            ? `€${row.original.budget.toLocaleString()}`
            : "—"}
        </span>
      ),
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

export function CampaignsTable({
  campaigns,
  relatedLabel,
}: CampaignsTableProps) {
  const columns = createColumns(relatedLabel);

  const { table } = useDataTable({
    data: campaigns,
    columns,
    pageCount: Math.ceil(campaigns.length / 10),
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  if (campaigns.length === 0) {
    return <EmptyState icon={Megaphone} message="No campaigns yet." />;
  }

  return <DataTable table={table} />;
}
