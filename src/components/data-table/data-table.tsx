"use client";

import {
  flexRender,
  type Row,
  type Table as TanstackTable,
} from "@tanstack/react-table";
import { Inbox, type LucideIcon, SearchX } from "lucide-react";
import type * as React from "react";
import { DataTablePagination } from "@/components/data-table/data-table-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getColumnPinningStyle } from "@/lib/data-table";
import { cn } from "@/lib/utils";

const INTERACTIVE_SELECTORS =
  "a, button, input, select, textarea, [role='checkbox'], [role='menuitem']";

interface DataTableEmptyState {
  icon?: LucideIcon;
  message: string;
  description?: string;
  action?: React.ReactNode;
}

interface DataTableProps<TData> extends React.ComponentProps<"div"> {
  table: TanstackTable<TData>;
  onRowClick?: (row: Row<TData>) => void;
  emptyState?: DataTableEmptyState;
  /** `when-needed` drops the pager while every row fits on one page. */
  pagination?: "always" | "when-needed";
}

export function DataTable<TData>({
  table,
  onRowClick,
  emptyState,
  pagination = "always",
  children,
  className,
  ...props
}: DataTableProps<TData>) {
  const explicitSizes = new Map<string, number>();
  for (const def of table.options.columns) {
    const id =
      def.id ?? ("accessorKey" in def ? String(def.accessorKey) : undefined);
    if (id != null && def.size != null) explicitSizes.set(id, def.size);
  }

  const isFiltered = table.getState().columnFilters.length > 0;
  const showPagination = pagination === "always" || table.getPageCount() > 1;

  return (
    <div
      className={cn("flex w-full flex-col gap-2.5 overflow-auto", className)}
      {...props}
    >
      {children}
      <div className="overflow-hidden rounded-lg border border-border/60 shadow-sm">
        <Table className={cn(explicitSizes.size > 0 && "table-fixed")}>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    colSpan={header.colSpan}
                    style={{
                      ...getColumnPinningStyle({ column: header.column }),
                      ...(explicitSizes.has(header.column.id) && {
                        width: explicitSizes.get(header.column.id),
                      }),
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
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => {
                return (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && "selected"}
                    className={cn("group/row", onRowClick && "cursor-pointer")}
                    onClick={
                      onRowClick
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
                        style={{
                          ...getColumnPinningStyle({ column: cell.column }),
                        }}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={table.getAllColumns().length}>
                  <EmptyState
                    variant="panel"
                    icon={isFiltered ? SearchX : (emptyState?.icon ?? Inbox)}
                    message={
                      isFiltered
                        ? "No results"
                        : (emptyState?.message ?? "No data yet")
                    }
                    description={
                      isFiltered
                        ? "Try adjusting your filters."
                        : emptyState?.description
                    }
                    action={isFiltered ? undefined : emptyState?.action}
                  />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {showPagination && (
        <div className="flex flex-col gap-2.5">
          <DataTablePagination table={table} />
        </div>
      )}
    </div>
  );
}
