"use client";

import { X } from "lucide-react";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { useDataTable } from "./data-table-context";

interface BulkActionsProps<TData> {
  children: (props: {
    rows: TData[];
    clearSelection: () => void;
  }) => React.ReactNode;
}

export function BulkActions<TData>({ children }: BulkActionsProps<TData>) {
  const { table } = useDataTable<TData>();
  const selectedRows = table.getFilteredSelectedRowModel().rows;

  if (selectedRows.length === 0) return null;

  const clearSelection = () => table.resetRowSelection();
  const rows = selectedRows.map((r) => r.original);

  return (
    <div className="bg-muted flex items-center gap-3 rounded-lg border px-4 py-2">
      <span className="text-sm font-medium">
        {selectedRows.length} selected
      </span>
      <div className="bg-border h-4 w-px" />
      <div className="flex items-center gap-2">
        {children({ rows, clearSelection })}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto"
        onClick={clearSelection}
      >
        <X data-icon="inline-start" />
        Clear
      </Button>
    </div>
  );
}
