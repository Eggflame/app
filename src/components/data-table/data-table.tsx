"use client";

import { flexRender, type RowData } from "@tanstack/react-table";
import type * as React from "react";
import { DataTablePagination } from "@/components/data-table/data-table-pagination";
import { EmptyIcon, type Icon, NoResultsIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getColumnWidthStyle,
  getFixedTableMinWidth,
  getMobileColumnClassName,
  isTableFiltered,
  NARROW_FLEXIBLE_COLUMN_MIN_WIDTH,
} from "@/lib/data-table";
import type { DataTableInstance, DataTableRow } from "@/lib/table-features";
import { cn } from "@/lib/utils";

const UNPINNED_CELL_STYLE: React.CSSProperties = {
  opacity: 1,
  position: "relative",
};

const INTERACTIVE_SELECTORS =
  "a, button, input, select, textarea, [role='checkbox'], [role='menuitem']";

interface DataTableEmptyState {
  icon?: Icon;
  message: string;
  description?: string;
  action?: React.ReactNode;
}

interface DataTableProps<TData extends RowData>
  extends React.ComponentProps<"div"> {
  table: DataTableInstance<TData>;
  onRowClick?: (row: DataTableRow<TData>) => void;
  isRowClickable?: (row: DataTableRow<TData>) => boolean;
  emptyState?: DataTableEmptyState;
  filteredEmptyState?: DataTableEmptyState;
}

export function DataTable<TData extends RowData>({
  table,
  onRowClick,
  isRowClickable,
  emptyState,
  filteredEmptyState,
  children,
  className,
  ...props
}: DataTableProps<TData>) {
  const explicitSizes = new Map<string, number>();
  const minSizes = new Map<string, number>();
  for (const def of table.options.columns) {
    const id =
      def.id ?? ("accessorKey" in def ? String(def.accessorKey) : undefined);
    if (id == null) continue;
    if (def.size != null) explicitSizes.set(id, def.size);
    if (def.minSize != null) minSizes.set(id, def.minSize);
  }
  const isFixed = explicitSizes.size > 0;
  const minWidth = isFixed
    ? getFixedTableMinWidth(
        table.getVisibleLeafColumns().map((column) => ({
          size: explicitSizes.get(column.id),
          minSize: minSizes.get(column.id),
        })),
      )
    : undefined;
  const narrowMinWidth = isFixed
    ? getFixedTableMinWidth(
        table
          .getVisibleLeafColumns()
          .filter((column) => !column.columnDef.meta?.hideOnMobile)
          .map((column) => ({
            size:
              column.columnDef.meta?.mobileSize ?? explicitSizes.get(column.id),
            minSize: NARROW_FLEXIBLE_COLUMN_MIN_WIDTH,
          })),
      )
    : undefined;

  const canGlobalFilter = table
    .getAllColumns()
    .some((column) => column.getCanGlobalFilter());
  const isFiltered = isTableFiltered({
    columnFilters: table.state.columnFilters,
    initialColumnFilters: table.initialState.columnFilters,
    globalFilter: table.state.globalFilter,
    canGlobalFilter,
  });
  const showPagination = table.getPageCount() > 1;
  const { rows } = table.getRowModel();

  return (
    <div
      className={cn(
        "@container flex w-full flex-col gap-2.5 overflow-auto",
        className,
      )}
      {...props}
    >
      {children}
      <div className="overflow-hidden rounded-lg border border-border">
        {rows.length > 0 ? (
          <Table
            className={cn(
              isFixed && "table-fixed",
              "min-w-(--table-min-w-m) @min-[40rem]:min-w-(--table-min-w) @max-[40rem]:[&_td,&_th]:px-2",
            )}
            style={
              minWidth == null
                ? undefined
                : ({
                    "--table-min-w": `${minWidth}px`,
                    "--table-min-w-m": `${narrowMinWidth}px`,
                  } as React.CSSProperties)
            }
          >
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      aria-sort={
                        header.column.getSortIndex() === 0
                          ? header.column.getIsSorted() === "desc"
                            ? "descending"
                            : "ascending"
                          : undefined
                      }
                      className={cn(
                        getMobileColumnClassName(header.column.columnDef.meta),
                        explicitSizes.has(header.column.id) &&
                          "w-(--col-w-m) @min-[40rem]:w-(--col-w)",
                      )}
                      style={{
                        ...UNPINNED_CELL_STYLE,
                        ...(getColumnWidthStyle(
                          explicitSizes.get(header.column.id),
                          header.column.columnDef.meta?.mobileSize,
                        ) as React.CSSProperties),
                      }}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const clickable =
                  onRowClick != null && (isRowClickable?.(row) ?? true);
                return (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && "selected"}
                    className={cn(
                      "group/row [--row-bg:var(--background)] hover:[--row-bg:color-mix(in_oklab,var(--muted)_50%,var(--background))] data-[state=selected]:[--row-bg:var(--muted)] focus-visible:[--row-bg:color-mix(in_oklab,var(--muted)_50%,var(--background))] has-[button:hover]:[--row-bg:var(--background)]",
                      clickable &&
                        "cursor-pointer outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
                    )}
                    tabIndex={clickable ? 0 : undefined}
                    onKeyDown={
                      clickable
                        ? (event) => {
                            const target = event.target as HTMLElement;
                            if (
                              event.key === "Enter" &&
                              !target.closest(INTERACTIVE_SELECTORS)
                            ) {
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                    onClick={
                      clickable
                        ? (event) => {
                            const target = event.target as HTMLElement;
                            if (target.closest(INTERACTIVE_SELECTORS)) return;
                            onRowClick(row);
                          }
                        : undefined
                    }
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={getMobileColumnClassName(
                          cell.column.columnDef.meta,
                        )}
                        style={UNPINNED_CELL_STYLE}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            variant="panel"
            className="border-0"
            icon={
              isFiltered
                ? (filteredEmptyState?.icon ?? NoResultsIcon)
                : (emptyState?.icon ?? EmptyIcon)
            }
            message={
              isFiltered
                ? (filteredEmptyState?.message ?? "No results")
                : (emptyState?.message ?? "No data yet")
            }
            description={
              isFiltered
                ? filteredEmptyState
                  ? filteredEmptyState.description
                  : "Try adjusting your filters."
                : emptyState?.description
            }
            action={
              isFiltered ? filteredEmptyState?.action : emptyState?.action
            }
          />
        )}
      </div>
      {showPagination && (
        <div className="flex flex-col gap-2.5">
          <DataTablePagination table={table} />
        </div>
      )}
    </div>
  );
}
