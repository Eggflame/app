import type { Column, ColumnFiltersState } from "@tanstack/react-table";
import { dataTableConfig } from "@/config/data-table";
import type { FilterOperator, FilterVariant } from "@/types/data-table";

export function getColumnPinningStyle<TData>({
  column,
  withBorder = false,
}: {
  column: Column<TData>;
  withBorder?: boolean;
}): React.CSSProperties {
  const isPinned = column.getIsPinned();
  const isLastLeftPinnedColumn =
    isPinned === "left" && column.getIsLastColumn("left");
  const isFirstRightPinnedColumn =
    isPinned === "right" && column.getIsFirstColumn("right");

  return {
    boxShadow: withBorder
      ? isLastLeftPinnedColumn
        ? "-4px 0 4px -4px var(--border) inset"
        : isFirstRightPinnedColumn
          ? "4px 0 4px -4px var(--border) inset"
          : undefined
      : undefined,
    left: isPinned === "left" ? `${column.getStart("left")}px` : undefined,
    right: isPinned === "right" ? `${column.getAfter("right")}px` : undefined,
    opacity: isPinned ? 0.97 : 1,
    position: isPinned ? "sticky" : "relative",
    background: isPinned ? "var(--background)" : undefined,
    width: isPinned ? column.getSize() : undefined,
    zIndex: isPinned ? 1 : undefined,
  };
}

export function getFilterOperators(filterVariant: FilterVariant) {
  const operatorMap: Record<
    FilterVariant,
    { label: string; value: FilterOperator }[]
  > = {
    text: dataTableConfig.textOperators,
    number: dataTableConfig.numericOperators,
    range: dataTableConfig.numericOperators,
    date: dataTableConfig.dateOperators,
    dateRange: dataTableConfig.dateOperators,
    boolean: dataTableConfig.booleanOperators,
    select: dataTableConfig.selectOperators,
    multiSelect: dataTableConfig.multiSelectOperators,
  };

  return operatorMap[filterVariant] ?? dataTableConfig.textOperators;
}

export function getDefaultFilterOperator(filterVariant: FilterVariant) {
  const operators = getFilterOperators(filterVariant);

  return operators[0]?.value ?? (filterVariant === "text" ? "iLike" : "eq");
}

function normalizeFilterValue(value: unknown): string | string[] {
  return Array.isArray(value) ? [...value].sort() : (value as string);
}

/** Order-insensitive equality, so a reordered multiSelect filter still counts as "unchanged". */
function areColumnFiltersEqual(
  a: ColumnFiltersState,
  b: ColumnFiltersState,
): boolean {
  if (a.length !== b.length) return false;
  const bById = new Map(b.map((filter) => [filter.id, filter.value]));
  return a.every((filter) => {
    if (!bById.has(filter.id)) return false;
    const left = normalizeFilterValue(filter.value);
    const right = normalizeFilterValue(bById.get(filter.id));
    if (Array.isArray(left) || Array.isArray(right)) {
      return JSON.stringify(left) === JSON.stringify(right);
    }
    return left === right;
  });
}

export function isTableFiltered({
  columnFilters,
  initialColumnFilters,
  globalFilter,
  canGlobalFilter,
}: {
  columnFilters: ColumnFiltersState;
  initialColumnFilters: ColumnFiltersState;
  globalFilter?: string;
  canGlobalFilter: boolean;
}): boolean {
  return (
    !areColumnFiltersEqual(columnFilters, initialColumnFilters) ||
    (canGlobalFilter && (globalFilter?.length ?? 0) > 0)
  );
}

export const FLEXIBLE_COLUMN_MIN_WIDTH = 160;

/**
 * Under `table-fixed`, a column without a width only gets what the sized
 * columns leave, down to zero. This floor makes the table scroll instead.
 */
export function getFixedTableMinWidth(
  columns: { size?: number; minSize?: number }[],
): number {
  return columns.reduce(
    (total, column) =>
      total + (column.size ?? column.minSize ?? FLEXIBLE_COLUMN_MIN_WIDTH),
    0,
  );
}

export function getMobileColumnClassName(meta?: {
  hideOnMobile?: boolean;
}): string | undefined {
  return meta?.hideOnMobile ? "max-md:hidden" : undefined;
}

export function getColumnWidthStyle(
  size: number | undefined,
  mobileSize: number | undefined,
): Record<string, string> {
  if (size == null) return {};
  return {
    "--col-w": `${size}px`,
    "--col-w-m": `${mobileSize ?? size}px`,
  };
}
