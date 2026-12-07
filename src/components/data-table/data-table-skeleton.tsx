import { ControlSkeleton, TextSkeleton } from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";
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
  NARROW_FLEXIBLE_COLUMN_MIN_WIDTH,
} from "@/lib/data-table";
import { cn } from "@/lib/utils";

export interface SkeletonColumn {
  label?: string;
  size?: number;
  minSize?: number;
  mobileSize?: number;
  hideOnMobile?: boolean;
  twoLines?: boolean;
  right?: boolean;
}

function columnClassName({ size, hideOnMobile, right }: SkeletonColumn) {
  return cn(
    hideOnMobile && "@max-[40rem]:hidden",
    size && "w-(--col-w-m) @min-[40rem]:w-(--col-w)",
    right && "text-right",
  );
}

export function DataTableSkeleton({
  columns,
  rows = 5,
  search = true,
  filters = [],
  action,
  searchLast = false,
  toolbar = true,
}: {
  columns: SkeletonColumn[];
  rows?: number;
  search?: boolean;
  filters?: string[];
  action?: string;
  searchLast?: boolean;
  toolbar?: boolean;
}) {
  const searchInput = search && (
    <ControlSkeleton className="h-8 w-40 lg:w-56" />
  );

  const isFixed = columns.some((column) => column.size != null);
  const minWidths = isFixed
    ? ({
        "--table-min-w": `${getFixedTableMinWidth(columns)}px`,
        "--table-min-w-m": `${getFixedTableMinWidth(
          columns
            .filter((column) => !column.hideOnMobile)
            .map((column) => ({
              size: column.mobileSize ?? column.size,
              minSize: NARROW_FLEXIBLE_COLUMN_MIN_WIDTH,
            })),
        )}px`,
      } as React.CSSProperties)
    : undefined;

  return (
    <div className="@container flex w-full flex-col gap-2.5 overflow-auto">
      {toolbar && (
        <div className="flex w-full items-start justify-between gap-2 p-1">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {!searchLast && searchInput}
            {filters.map((width) => (
              <ControlSkeleton key={width} className={width} />
            ))}
            {searchLast && searchInput}
          </div>
          <div className="flex items-center gap-2">
            {action && <ControlSkeleton className={action} />}
            <Skeleton className="hidden h-8 w-18 lg:block" />
          </div>
        </div>
      )}
      <div className="overflow-hidden rounded-lg border border-border">
        <Table
          className={cn(
            isFixed && "table-fixed",
            "min-w-(--table-min-w-m) @min-[40rem]:min-w-(--table-min-w) @max-[40rem]:[&_td,&_th]:px-2",
          )}
          style={minWidths}
        >
          <TableHeader>
            <TableRow>
              {columns.map((column, index) => (
                <TableHead
                  key={index}
                  className={columnClassName(column)}
                  style={getColumnWidthStyle(column.size, column.mobileSize)}
                >
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: rows }, (_, row) => (
              <TableRow key={row}>
                {columns.map((column, index) => (
                  <TableCell key={index} className={columnClassName(column)}>
                    {column.label && (
                      <>
                        <TextSkeleton
                          className={cn(
                            "text-sm",
                            column.right && "justify-end",
                          )}
                          width="w-3/4 max-w-32"
                        />
                        {column.twoLines && (
                          <TextSkeleton
                            className={cn(
                              "text-xs",
                              column.right && "justify-end",
                            )}
                            width="w-1/2 max-w-24"
                          />
                        )}
                      </>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
