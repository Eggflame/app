"use client";

import type { Table } from "@tanstack/react-table";
import {
  ActionBar,
  ActionBarSelection,
} from "@/components/ui/action-bar";
import type { Organization } from "./columns";

interface OrganizationsActionBarProps {
  table: Table<Organization>;
}

export function OrganizationsActionBar({ table }: OrganizationsActionBarProps) {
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
