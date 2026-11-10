"use client";

import { Archive, Megaphone, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import {
  filterCampaignsByStatus,
  isArchivedOnlyFilter,
} from "./campaign-status-filter";
import { type CampaignRow, columns } from "./columns";

interface DataTableProps {
  data: CampaignRow[];
}

export function CampaignsDataTable({ data }: DataTableProps) {
  const router = useRouter();

  const { table } = usePersistedDataTable({
    data,
    filterData: filterCampaignsByStatus,
    columns,
    storageKey: "admin-table:campaigns",
    initialState: {
      sorting: [{ id: "waitingOn", desc: false }],
      columnVisibility: { createdAt: false },
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    clearOnDefault: true,
    getRowId: (row) => row.id,
  });

  const addCampaignButton = (
    <Button size="sm" asChild>
      <Link href="/admin/campaigns/new">
        <Plus data-icon="inline-start" />
        <span className="hidden sm:inline">Add campaign</span>
      </Link>
    </Button>
  );

  if (data.length === 0) {
    return (
      <EmptyState
        icon={Megaphone}
        message="No campaigns yet"
        action={addCampaignButton}
      />
    );
  }

  return (
    <DataTable
      table={table}
      onRowClick={(row) => router.push(`/admin/campaigns/${row.original.id}`)}
      filteredEmptyState={
        isArchivedOnlyFilter(table.getState().columnFilters)
          ? { icon: Archive, message: "No archived campaigns" }
          : undefined
      }
    >
      <DataTableToolbar table={table}>{addCampaignButton}</DataTableToolbar>
    </DataTable>
  );
}
