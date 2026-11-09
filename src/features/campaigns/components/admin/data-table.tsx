"use client";

import { Archive, Megaphone, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePersistedDataTable } from "@/hooks/use-persisted-data-table";
import {
  type CampaignView,
  DEFAULT_CAMPAIGN_VIEW,
  filterCampaignsByView,
  parseCampaignView,
  resolveCampaignView,
} from "./campaign-view";
import { type CampaignRow, columns } from "./columns";

const VIEW_STORAGE_KEY = "admin-table:campaigns:view";

function readStoredView() {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredView(view: CampaignView) {
  try {
    if (view === DEFAULT_CAMPAIGN_VIEW) {
      window.localStorage.removeItem(VIEW_STORAGE_KEY);
    } else {
      window.localStorage.setItem(VIEW_STORAGE_KEY, view);
    }
  } catch {}
}

function useCampaignView() {
  const urlView = useSearchParams().get("view");
  const [view, setViewState] = useState(() =>
    resolveCampaignView(urlView, null),
  );

  useEffect(() => {
    if (parseCampaignView(urlView)) return;
    setViewState(resolveCampaignView(null, readStoredView()));
  }, [urlView]);

  const setView = useCallback((next: CampaignView) => {
    setViewState(next);
    writeStoredView(next);
  }, []);

  return [view, setView] as const;
}

interface DataTableProps {
  data: CampaignRow[];
}

export function CampaignsDataTable({ data }: DataTableProps) {
  const router = useRouter();
  const [view, setView] = useCampaignView();
  const rows = useMemo(() => filterCampaignsByView(data, view), [data, view]);

  const { table } = usePersistedDataTable({
    data: rows,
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

  const viewSwitch = (
    <Tabs
      value={view}
      onValueChange={(value) => {
        const next = parseCampaignView(value);
        if (next) setView(next);
      }}
      className="sm:ml-auto"
    >
      <TabsList aria-label="Campaign view" className="h-8! rounded-md">
        <TabsTrigger value="current" className="rounded-sm">
          Current
        </TabsTrigger>
        <TabsTrigger value="archived" className="rounded-sm">
          Archived
        </TabsTrigger>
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
      emptyState={
        view === "archived"
          ? { icon: Archive, message: "No archived campaigns" }
          : undefined
      }
    >
      <DataTableToolbar table={table} extraFilters={viewSwitch}>
        {addCampaignButton}
      </DataTableToolbar>
    </DataTable>
  );
}
