"use client";

import type { Table } from "@tanstack/react-table";
import {
  ActionBar,
  ActionBarSelection,
} from "@/components/ui/action-bar";
import type { CampaignRow } from "./campaigns-sub-columns";

interface CampaignsSubActionBarProps {
  table: Table<CampaignRow>;
}

export function CampaignsSubActionBar({ table }: CampaignsSubActionBarProps) {
  const rows = table.getFilteredSelectedRowModel().rows;

  return (
    <ActionBar
      open={rows.length > 0}
      onOpenChange={(open) => {
        if (!open) table.toggleAllRowsSelected(false);
      }}
    >
      <ActionBarSelection>{rows.length} selected</ActionBarSelection>
    </ActionBar>
  );
}
