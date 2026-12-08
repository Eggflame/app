"use client";

import type { RowData } from "@tanstack/react-table";
import * as React from "react";
import { DataTableFacetedFilter } from "@/components/data-table/data-table-faceted-filter";
import { DataTableViewOptions } from "@/components/data-table/data-table-view-options";
import { CloseIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isTableFiltered } from "@/lib/data-table";
import type { DataTableColumn, DataTableInstance } from "@/lib/table-features";
import { cn } from "@/lib/utils";

interface DataTableToolbarProps<TData extends RowData>
  extends React.ComponentProps<"div"> {
  table: DataTableInstance<TData>;
  searchPlaceholder?: string;
}

export function DataTableToolbar<TData extends RowData>({
  table,
  children,
  className,
  searchPlaceholder = "Search...",
  ...props
}: DataTableToolbarProps<TData>) {
  const canGlobalFilter = table
    .getAllColumns()
    .some((column) => column.getCanGlobalFilter());

  const isFiltered = isTableFiltered({
    columnFilters: table.state.columnFilters,
    initialColumnFilters: table.initialState.columnFilters,
    globalFilter: table.state.globalFilter,
    canGlobalFilter,
  });

  const columns = table
    .getAllColumns()
    .filter((column) => column.getCanFilter())
    .sort(
      (a, b) =>
        Number(b.columnDef.meta?.variant === "text") -
        Number(a.columnDef.meta?.variant === "text"),
    );

  const onReset = React.useCallback(() => {
    const resetPersistedState = table.options.meta?.resetPersistedState;
    if (resetPersistedState) {
      resetPersistedState();
    } else {
      table.resetColumnFilters();
    }
    table.resetGlobalFilter();
  }, [table]);

  return (
    <div
      role="toolbar"
      aria-orientation="horizontal"
      className={cn(
        "flex w-full items-start justify-between gap-2 p-1",
        className,
      )}
      {...props}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {canGlobalFilter && (
          <SearchInput
            placeholder={searchPlaceholder}
            value={(table.state.globalFilter as string) ?? ""}
            onValueChange={(value) => table.setGlobalFilter(value)}
          />
        )}
        {columns.map((column) => (
          <DataTableToolbarFilter key={column.id} column={column} />
        ))}
        {isFiltered && (
          <Button
            aria-label="Reset filters"
            variant="outline"
            className="border-dashed"
            onClick={onReset}
          >
            <CloseIcon />
            Reset
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        {children}
        <DataTableViewOptions table={table} align="end" />
      </div>
    </div>
  );
}
function SearchInput({
  value,
  onValueChange,
  ...props
}: {
  value: string;
  placeholder?: string;
  onValueChange: (value: string) => void;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  const [early, setEarly] = React.useState<
    { typed: string } | "focused" | null
  >(null);

  React.useLayoutEffect(() => {
    const input = ref.current;
    if (!input) return;
    if (input.value !== input.defaultValue) setEarly({ typed: input.value });
    else if (input === document.activeElement) setEarly("focused");
  }, []);

  React.useLayoutEffect(() => {
    if (early === null) return;
    if (early === "focused") ref.current?.select();
    else onValueChange(early.typed);
    setEarly(null);
  }, [early, onValueChange]);

  return (
    <Input
      {...props}
      ref={ref}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      className="h-8 w-40 lg:w-56"
    />
  );
}

interface DataTableToolbarFilterProps<TData extends RowData> {
  column: DataTableColumn<TData>;
}

function DataTableToolbarFilter<TData extends RowData>({
  column,
}: DataTableToolbarFilterProps<TData>) {
  {
    const columnMeta = column.columnDef.meta;

    const onFilterRender = React.useCallback(() => {
      if (!columnMeta?.variant) return null;

      switch (columnMeta.variant) {
        case "text":
          return (
            <SearchInput
              placeholder={columnMeta.placeholder ?? columnMeta.label}
              value={(column.getFilterValue() as string) ?? ""}
              onValueChange={(value) => column.setFilterValue(value)}
            />
          );

        case "number":
          return (
            <div className="relative">
              <Input
                type="number"
                inputMode="numeric"
                placeholder={columnMeta.placeholder ?? columnMeta.label}
                value={(column.getFilterValue() as string) ?? ""}
                onChange={(event) => column.setFilterValue(event.target.value)}
                className={cn("h-8 w-[120px]", columnMeta.unit && "pr-8")}
              />
              {columnMeta.unit && (
                <span className="absolute top-0 right-0 bottom-0 flex items-center rounded-r-md bg-accent px-2 text-muted-foreground text-sm">
                  {columnMeta.unit}
                </span>
              )}
            </div>
          );

        case "select":
        case "multiSelect":
          return (
            <DataTableFacetedFilter
              column={column}
              title={columnMeta.label ?? column.id}
              options={columnMeta.options ?? []}
              multiple={columnMeta.variant === "multiSelect"}
            />
          );

        default:
          return null;
      }
    }, [column, columnMeta]);

    return onFilterRender();
  }
}
