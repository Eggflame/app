"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { useDataTable } from "@/hooks/use-data-table";
import { type CampaignRow, createColumns } from "./campaigns-sub-columns";

interface CampaignsSubDataTableProps {
  campaigns: CampaignRow[];
  relatedLabel: "Brand" | "Creator";
}

export function CampaignsSubDataTable({
  campaigns,
  relatedLabel,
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
    >
      <DataTableToolbar table={table}>
        <Button size="sm" asChild>
          <Link href="/admin/campaigns/new">
            <Plus data-icon="inline-start" />
            <span className="hidden sm:inline">New Campaign</span>
          </Link>
        </Button>
      </DataTableToolbar>
    </DataTable>
  );
}
