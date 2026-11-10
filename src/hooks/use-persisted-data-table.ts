"use client";

import {
  type ColumnFiltersState,
  getCoreRowModel,
  getFacetedMinMaxValues,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type RowSelectionState,
  type SortingState,
  type TableOptions,
  type TableState,
  type Updater,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { useSearchParams } from "next/navigation";
import * as React from "react";

import { useTableQueryState } from "@/hooks/use-table-query-state";
import {
  clearStoredTableState,
  mergeColumnFilters,
  mergePersistedTableState,
  parseUrlColumnFilters,
  readStoredTableState,
  type StoredTableState,
  writeStoredTableState,
} from "@/lib/table-persistence";
import type { ExtendedColumnSort } from "@/types/data-table";

const PAGE_KEY = "page";
const PER_PAGE_KEY = "perPage";
const SEARCH_KEY = "q";
const DEBOUNCE_MS = 300;
const THROTTLE_MS = 50;

interface UsePersistedDataTableProps<TData>
  extends Omit<
    TableOptions<TData>,
    | "state"
    | "pageCount"
    | "getCoreRowModel"
    | "manualFiltering"
    | "manualPagination"
    | "manualSorting"
  > {
  storageKey: string;
  filterData?: (data: TData[], columnFilters: ColumnFiltersState) => TData[];
  initialState?: Omit<Partial<TableState>, "sorting"> & {
    sorting?: ExtendedColumnSort<TData>[];
  };
  clearOnDefault?: boolean;
}

export function usePersistedDataTable<TData>(
  props: UsePersistedDataTableProps<TData>,
) {
  const {
    columns,
    data,
    filterData,
    initialState,
    storageKey,
    clearOnDefault = false,
    ...tableProps
  } = props;

  const searchParams = useSearchParams();

  const queryStateOptions = React.useMemo(
    () => ({
      history: "replace" as const,
      scroll: false,
      shallow: true,
      throttleMs: THROTTLE_MS,
      debounceMs: DEBOUNCE_MS,
      clearOnDefault,
    }),
    [clearOnDefault],
  );

  const { pagination, onPaginationChange, globalFilter, onGlobalFilterChange } =
    useTableQueryState({
      pageKey: PAGE_KEY,
      perPageKey: PER_PAGE_KEY,
      searchKey: SEARCH_KEY,
      queryStateOptions,
      debounceMs: DEBOUNCE_MS,
      initialPageSize: initialState?.pagination?.pageSize,
    });

  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>(
    initialState?.rowSelection ?? {},
  );

  const columnIds = React.useMemo(
    () => new Set(columns.flatMap((column) => (column.id ? [column.id] : []))),
    [columns],
  );

  const filterableColumns = React.useMemo(
    () => columns.filter((column) => column.enableColumnFilter),
    [columns],
  );

  const [defaults] = React.useState(() => ({
    sorting: (initialState?.sorting ?? []) as SortingState,
    columnFilters: initialState?.columnFilters ?? [],
    columnVisibility: initialState?.columnVisibility ?? {},
  }));

  const [urlColumnFilters] = React.useState<ColumnFiltersState>(() => {
    const multiSelectColumns = filterableColumns.map((column) => ({
      id: column.id ?? "",
      multiSelect: Boolean(column.meta?.options),
    }));
    return parseUrlColumnFilters(searchParams, multiSelectColumns);
  });

  const [sorting, setSortingState] = React.useState<SortingState>(
    defaults.sorting,
  );
  const [columnFilters, setColumnFiltersState] =
    React.useState<ColumnFiltersState>(() =>
      mergeColumnFilters(
        defaults.columnFilters,
        undefined,
        urlColumnFilters,
        columnIds,
      ),
    );
  const [columnVisibility, setColumnVisibilityState] =
    React.useState<VisibilityState>(defaults.columnVisibility);

  const visibleData = React.useMemo(
    () => (filterData ? filterData(data, columnFilters) : data),
    [data, filterData, columnFilters],
  );

  const latestRef = React.useRef<StoredTableState>({
    sorting,
    columnFilters,
    columnVisibility,
  });
  React.useEffect(() => {
    latestRef.current = { sorting, columnFilters, columnVisibility };
  });

  React.useEffect(() => {
    const stored = readStoredTableState(storageKey);
    if (!stored) return;
    const merged = mergePersistedTableState(
      defaults,
      stored,
      urlColumnFilters,
      columnIds,
    );
    setSortingState(merged.sorting);
    setColumnFiltersState(merged.columnFilters);
    setColumnVisibilityState(merged.columnVisibility);
  }, [storageKey, defaults, urlColumnFilters, columnIds]);

  const onSortingChange = React.useCallback(
    (updaterOrValue: Updater<SortingState>) => {
      setSortingState((prev) => {
        const next =
          typeof updaterOrValue === "function"
            ? updaterOrValue(prev)
            : updaterOrValue;
        writeStoredTableState(storageKey, {
          ...latestRef.current,
          sorting: next,
        });
        return next;
      });
    },
    [storageKey],
  );

  const onColumnFiltersChange = React.useCallback(
    (updaterOrValue: Updater<ColumnFiltersState>) => {
      setColumnFiltersState((prev) => {
        const next =
          typeof updaterOrValue === "function"
            ? updaterOrValue(prev)
            : updaterOrValue;
        writeStoredTableState(storageKey, {
          ...latestRef.current,
          columnFilters: next,
        });
        return next;
      });
    },
    [storageKey],
  );

  const onColumnVisibilityChange = React.useCallback(
    (updaterOrValue: Updater<VisibilityState>) => {
      setColumnVisibilityState((prev) => {
        const next =
          typeof updaterOrValue === "function"
            ? updaterOrValue(prev)
            : updaterOrValue;
        writeStoredTableState(storageKey, {
          ...latestRef.current,
          columnVisibility: next,
        });
        return next;
      });
    },
    [storageKey],
  );

  const resetPersistedState = React.useCallback(() => {
    setSortingState(defaults.sorting);
    setColumnFiltersState(defaults.columnFilters);
    setColumnVisibilityState(defaults.columnVisibility);
    clearStoredTableState(storageKey);
  }, [storageKey, defaults]);

  const table = useReactTable({
    ...tableProps,
    data: visibleData,
    columns,
    initialState,
    state: {
      pagination,
      sorting,
      columnVisibility,
      rowSelection,
      columnFilters,
      globalFilter,
    },
    defaultColumn: {
      ...tableProps.defaultColumn,
      enableColumnFilter: false,
      enableGlobalFilter: false,
    },
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onPaginationChange,
    onSortingChange,
    onColumnFiltersChange,
    onGlobalFilterChange,
    onColumnVisibilityChange,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    getFacetedMinMaxValues: getFacetedMinMaxValues(),
    manualPagination: false,
    meta: {
      ...tableProps.meta,
      resetPersistedState,
    },
  });

  return { table };
}
