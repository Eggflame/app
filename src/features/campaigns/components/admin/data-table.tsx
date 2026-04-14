"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { useEntityModal } from "@/components/shared/entity-modal/entity-modal-provider";
import { Button } from "@/components/ui/button";
import { useDataTable } from "@/hooks/use-data-table";
import { CampaignsActionBar } from "./campaigns-action-bar";
import { type CampaignWithRelations, columns } from "./columns";

interface DataTableProps {
  data: CampaignWithRelations[];
}

export function CampaignsDataTable({ data }: DataTableProps) {
  const { openModal } = useEntityModal();
  const router = useRouter();

  const { table } = useDataTable({
    data,
    columns,
    pageCount: Math.ceil(data.length / 10),
    initialState: {
      sorting: [{ id: "name", desc: false }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    getRowId: (row) => row.id,
  });

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/campaigns/${row.original.id}`)}
      actionBar={<CampaignsActionBar table={table} />}
    >
      <DataTableToolbar table={table}>
        <Button size="sm" onClick={() => openModal("campaign")}>
          <Plus data-icon="inline-start" />
          <span className="hidden sm:inline">Add Campaign</span>
        </Button>
      </DataTableToolbar>
    </DataTable>
  );
}
