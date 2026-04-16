"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { useDataTable } from "@/hooks/use-data-table";
import { AddCampaignDialog } from "./add-campaign-dialog";
import { CampaignsSubActionBar } from "./campaigns-sub-action-bar";
import { createColumns, type CampaignRow } from "./campaigns-sub-columns";

interface CampaignsSubDataTableProps {
  campaigns: CampaignRow[];
  relatedLabel: "Brand" | "Creator";
  brandId: string;
  brands?: { id: string; name: string }[];
}

export function CampaignsSubDataTable({
  campaigns,
  relatedLabel,
  brandId,
  brands,
}: CampaignsSubDataTableProps) {
  const router = useRouter();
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

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/campaigns/${row.original.id}`)}
      actionBar={<CampaignsSubActionBar table={table} />}
    >
      <DataTableToolbar table={table}>
        <AddCampaignDialog brandId={brandId} brands={brands}>
          <Button size="sm">
            <Plus data-icon="inline-start" />
            <span className="hidden sm:inline">New Campaign</span>
          </Button>
        </AddCampaignDialog>
      </DataTableToolbar>
    </DataTable>
  );
}
