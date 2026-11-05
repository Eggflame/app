"use client";

import { Megaphone, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import { type CampaignRow, type CampaignView, columns } from "./columns";

interface DataTableProps {
  data: CampaignRow[];
}

export function CampaignsDataTable({ data }: DataTableProps) {
  const router = useRouter();
  const { table } = usePersistedDataTable({
    data,
    columns,
    storageKey: "admin-table:campaigns:v2",
    initialState: {
      sorting: [{ id: "waitingOn", desc: false }],
      columnFilters: [{ id: "view", value: "current" }],
      columnVisibility: { createdAt: false, view: false },
      pagination: { pageSize: 10, pageIndex: 0 },
    },
    clearOnDefault: true,
    getRowId: (row) => row.id,
  });

  const viewColumn = table.getColumn("view");
  const view: CampaignView =
    viewColumn?.getFilterValue() === "archived" ? "archived" : "current";

  const viewSwitch = (
    <Tabs
      value={view}
      onValueChange={(value) => viewColumn?.setFilterValue(value)}
    >
      <TabsList aria-label="Campaign view" className="h-8!">
        <TabsTrigger value="current">Current</TabsTrigger>
        <TabsTrigger value="archived">Archived</TabsTrigger>
      </TabsList>
    </Tabs>
  );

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
    >
      <DataTableToolbar table={table} className="flex-wrap">
        {viewSwitch}
        {addCampaignButton}
      </DataTableToolbar>
    </DataTable>
  );
}
