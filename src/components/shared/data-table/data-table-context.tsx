"use client";

import {
  type ColumnDef,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type RowSelectionState,
  type SortingState,
  type Table,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import * as React from "react";

interface DataTableContextValue<TData> {
  table: Table<TData>;
  columns: ColumnDef<TData, unknown>[];
  /** Opaque key that changes on every state update to force consumer re-renders. */
  _stateKey: number;
}

const DataTableContext =
  React.createContext<DataTableContextValue<never> | null>(null);

export function useDataTable<TData>(): DataTableContextValue<TData> {
  const ctx = React.useContext(DataTableContext);
  if (!ctx) {
    throw new Error("useDataTable must be used within DataTable.Root");
  }
  return ctx as unknown as DataTableContextValue<TData>;
}

interface RootProps<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  getRowId?: (row: TData) => string;
  enableRowSelection?: boolean;
  children: React.ReactNode;
}

export function Root<TData>({
  data,
  columns,
  getRowId,
  enableRowSelection = true,
  children,
}: RootProps<TData>) {
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>({});
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: 10,
  });

  // Counter that increments on every state change to guarantee context consumers re-render,
  // since useReactTable returns a stable object reference.
  const [stateKey, setStateKey] = React.useState(0);
  const bumpStateKey = React.useCallback(() => setStateKey((k) => k + 1), []);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnVisibility, rowSelection, pagination },
    getRowId:
      getRowId ?? ((row: TData) => (row as { id: string }).id?.toString()),
    enableRowSelection,
    onRowSelectionChange: (updater) => {
      setRowSelection(updater);
      bumpStateKey();
    },
    onSortingChange: (updater) => {
      setSorting(updater);
      bumpStateKey();
    },
    onColumnVisibilityChange: (updater) => {
      setColumnVisibility(updater);
      bumpStateKey();
    },
    onPaginationChange: (updater) => {
      setPagination(updater);
      bumpStateKey();
    },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  const contextValue = React.useMemo(
    () =>
      ({
        table,
        columns,
        _stateKey: stateKey,
      }) as unknown as DataTableContextValue<never>,
    [table, columns, stateKey],
  );

  return (
    <DataTableContext.Provider value={contextValue}>
      <div className="flex w-full flex-col justify-start gap-6">{children}</div>
    </DataTableContext.Provider>
  );
}
