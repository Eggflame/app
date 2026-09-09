"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { Button } from "@/components/ui/button";
import { useDataTable } from "@/hooks/use-data-table";
import { type CampaignRow, columns } from "./columns";

interface DataTableProps {
  data: CampaignRow[];
}

export function CampaignsDataTable({ data }: DataTableProps) {
  const router = useRouter();
  const { table } = useDataTable({
    data,
    columns,
    initialState: {
      sorting: [
        { id: "waitingOn", desc: false },
        { id: "lastActivity", desc: true },
      ],
      columnVisibility: { createdAt: false },
      columnFilters: [{ id: "status", value: ["draft", "active"] }],
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    clearOnDefault: true,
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
            <span className="hidden sm:inline">Add campaign</span>
          </Link>
        </Button>
      </DataTableToolbar>
    </DataTable>
  );
}
