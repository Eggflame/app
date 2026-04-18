"use client";

import type { Table } from "@tanstack/react-table";
import {
  ActionBar,
  ActionBarSelection,
} from "@/components/ui/action-bar";
import type { CampaignWithRelations } from "./columns";

interface CampaignsActionBarProps {
  table: Table<CampaignWithRelations>;
}

export function CampaignsActionBar({ table }: CampaignsActionBarProps) {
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
