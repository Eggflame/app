"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Text, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ActiveCampaignsCell } from "@/components/shared/active-campaigns-cell";
import { DateCell } from "@/components/shared/date-cell";
import { RegionCell } from "@/components/shared/region-cell";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AdminDeleteOrgCell } from "@/features/admins/components/admin-delete-org-cell";
import { useDataTable } from "@/hooks/use-data-table";

export type BrandRow = {
  id: string;
  name: string;
  createdAt: Date | string;
  currency: string;
  country: string | null;
  hasStripeCustomer: boolean;
  activeCampaignCount: number;
  lastActivity: Date | null;
};

const brandColumns: ColumnDef<BrandRow>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => (
      <div className="inline-flex items-center gap-1.5 font-medium">
        {row.original.name}
        {!row.original.hasStripeCustomer && (
          <Tooltip>
            <TooltipTrigger asChild>
              <TriangleAlert
                aria-label="No Stripe customer. Campaigns can't be created until billing is fixed."
                className="size-3.5 text-warning"
              />
            </TooltipTrigger>
            <TooltipContent>
              No Stripe customer. Campaigns can&apos;t be created until billing
              is fixed.
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    ),
    meta: {
      label: "Name",
      placeholder: "Search brands...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
    size: 260,
  },
  {
    id: "region",
    accessorFn: (row) => `${row.country ?? ""} ${row.currency}`,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Region" />
    ),
    cell: ({ row }) => (
      <RegionCell
        country={row.original.country}
        currency={row.original.currency}
      />
    ),
    meta: { label: "Region" },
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
        type="brand"
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 56,
  },
];

export function BrandsDataTable({ data }: { data: BrandRow[] }) {
  const router = useRouter();
  const { table } = useDataTable({
    data,
    columns: brandColumns,
    initialState: {
      sorting: [{ id: "lastActivity", desc: true }],
      columnVisibility: { createdAt: false },
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/brands/${row.original.id}`)}
    >
      <DataTableToolbar table={table}>
        <Button size="sm" asChild>
          <Link href="/admin/brands/new">
            <Plus data-icon="inline-start" />
            Add brand
          </Link>
        </Button>
      </DataTableToolbar>
    </DataTable>
  );
}
