"use client";

import { Building2, Plus, Text, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { ActiveCampaignsCell } from "@/components/shared/active-campaigns-cell";
import { DateCell } from "@/components/shared/date-cell";
import { EmptyState } from "@/components/shared/empty-state";
import { IdentityCell } from "@/components/shared/identity-cell";
import { RegionCell } from "@/components/shared/region-cell";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AdminDeleteOrgCell } from "@/features/admins/components/admin-delete-org-cell";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import type { ColumnDef } from "@/lib/table-features";

export type BrandRow = {
  id: string;
  name: string;
  createdAt: Date | string;
  currency: string;
  country: string | null;
  hasStripeCustomer: boolean;
  activeCampaignCount: number;
  deleteBlocker: string | null;
};

export const brandColumns: ColumnDef<BrandRow>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Brand" />
    ),
    cell: ({ row }) => (
      <IdentityCell
        primary={row.original.name}
        adornment={
          row.original.hasStripeCustomer ? null : (
            <Tooltip>
              <TooltipTrigger asChild>
                <TriangleAlert
                  aria-label="No Stripe customer. Campaigns can't be created until billing is fixed."
                  className="size-3.5 shrink-0 text-warning"
                />
              </TooltipTrigger>
              <TooltipContent>
                No Stripe customer. Campaigns can&apos;t be created until
                billing is fixed.
              </TooltipContent>
            </Tooltip>
          )
        }
      />
    ),
    meta: {
      label: "Brand",
      placeholder: "Search brands...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
    minSize: 220,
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
    meta: { label: "Region", hideOnMobile: true },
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
    meta: { label: "Campaigns", mobileSize: 112 },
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
        type="brand"
        deleteBlocker={row.original.deleteBlocker}
      />
    ),
    enableSorting: false,
    enableHiding: false,
    size: 56,
    meta: { hideOnMobile: true },
  },
];

export function BrandsDataTable({ data }: { data: BrandRow[] }) {
  const router = useRouter();
  const { table } = usePersistedDataTable({
    data,
    columns: brandColumns,
    storageKey: "admin-table:brands",
    initialState: {
      sorting: [{ id: "name", desc: false }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  const addBrandButton = (
    <Button asChild>
      <Link href="/admin/brands/new">
        <Plus data-icon="inline-start" />
        Add brand
      </Link>
    </Button>
  );

  if (data.length === 0) {
    return (
      <EmptyState
        icon={Building2}
        message="No brands yet"
        action={addBrandButton}
      />
    );
  }

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/brands/${row.original.id}`)}
    >
      <DataTableToolbar table={table}>{addBrandButton}</DataTableToolbar>
    </DataTable>
  );
}
