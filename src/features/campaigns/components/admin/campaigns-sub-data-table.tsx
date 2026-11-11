"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { useDataTable } from "@/hooks/use-data-table";
import { filterCampaignsByStatus } from "./campaign-status-filter";
import { type CampaignRow, createColumns } from "./campaigns-sub-columns";

interface CampaignsSubDataTableProps {
  campaigns: CampaignRow[];
  relatedLabel: "Brand" | "Creator";
  /** Rendered in the toolbar (e.g. a "New Campaign" button). */
  toolbarActions?: ReactNode;
}

export function CampaignsSubDataTable({
  campaigns,
  relatedLabel,
  toolbarActions,
}: CampaignsSubDataTableProps) {
  const router = useRouter();
  const columns = useMemo(() => createColumns(relatedLabel), [relatedLabel]);

  const { table } = useDataTable({
    data: campaigns,
    filterData: filterCampaignsByStatus,
    columns,
    initialState: {
      sorting: [{ id: "createdAt", desc: true }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/campaigns/${row.original.id}`)}
    >
      <DataTableToolbar table={table}>{toolbarActions}</DataTableToolbar>
    </DataTable>
  );
}
