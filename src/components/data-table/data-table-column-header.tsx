"use client";

import type { CellData, RowData } from "@tanstack/react-table";
import {
  ChevronUpDownIcon,
  CloseIcon,
  HideIcon,
  SortAscendingIcon,
  SortDescendingIcon,
} from "@/components/icons";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DataTableColumn } from "@/lib/table-features";
import { cn } from "@/lib/utils";

interface DataTableColumnHeaderProps<
  TData extends RowData,
  TValue extends CellData,
> extends React.ComponentProps<typeof DropdownMenuTrigger> {
  column: DataTableColumn<TData, TValue>;
  label: string;
  align?: "left" | "center" | "right";
}

export function DataTableColumnHeader<
  TData extends RowData,
  TValue extends CellData,
>({
  column,
  label,
  align = "left",
  className,
  ...props
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort() && !column.getCanHide()) {
    return (
      <div
        className={cn(
          "truncate",
          align === "right" && "text-right",
          align === "center" && "text-center",
          className,
        )}
      >
        {label}
      </div>
    );
  }

  // The trigger has 8px inner padding (px-2); the matching -8px outer margin
  // keeps the label flush with the cell content on the aligned edge. For
  // right-aligned columns the chevron flips to the label's left so the label
  // itself sits on the right edge, lining up with the numbers below. Centered
  // columns need no offsetting margin since the trigger is centered as a
  // whole rather than pinned to an edge.
  const trigger = (
    <DropdownMenuTrigger
      className={cn(
        "group flex h-8 min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 uppercase hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring data-[state=open]:bg-accent [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
        align === "right" && "-mr-2 flex-row-reverse",
        align === "left" && "-ml-2",
        className,
      )}
      {...props}
    >
      <span className="min-w-0 truncate">{label}</span>
      {column.getCanSort() &&
        (column.getIsSorted() === "desc" ? (
          <SortDescendingIcon />
        ) : column.getIsSorted() === "asc" ? (
          <SortAscendingIcon />
        ) : (
          <ChevronUpDownIcon className="opacity-0 transition-opacity @max-[40rem]:hidden group-hover:opacity-100 group-focus-visible:opacity-100 group-data-[state=open]:opacity-100" />
        ))}
    </DropdownMenuTrigger>
  );

  return (
    <DropdownMenu>
      {align === "right" ? (
        <div className="flex justify-end">{trigger}</div>
      ) : align === "center" ? (
        <div className="flex justify-center">{trigger}</div>
      ) : (
        trigger
      )}
      <DropdownMenuContent align="start" className="w-28">
        {column.getCanSort() && (
          <>
            <DropdownMenuCheckboxItem
              className="relative pr-8 pl-2 [&>span:first-child]:right-2 [&>span:first-child]:left-auto [&_svg]:text-muted-foreground"
              checked={column.getIsSorted() === "asc"}
              onClick={() => column.toggleSorting(false)}
            >
              <SortAscendingIcon />
              Asc
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              className="relative pr-8 pl-2 [&>span:first-child]:right-2 [&>span:first-child]:left-auto [&_svg]:text-muted-foreground"
              checked={column.getIsSorted() === "desc"}
              onClick={() => column.toggleSorting(true)}
            >
              <SortDescendingIcon />
              Desc
            </DropdownMenuCheckboxItem>
            {column.getIsSorted() && (
              <DropdownMenuItem
                className="pl-2 [&_svg]:text-muted-foreground"
                onClick={() => column.clearSorting()}
              >
                <CloseIcon />
                Reset
              </DropdownMenuItem>
            )}
          </>
        )}
        {column.getCanHide() && (
          <DropdownMenuCheckboxItem
            className="relative pr-8 pl-2 [&>span:first-child]:right-2 [&>span:first-child]:left-auto [&_svg]:text-muted-foreground"
            checked={!column.getIsVisible()}
            onClick={() => column.toggleVisibility(false)}
          >
            <HideIcon />
            Hide
          </DropdownMenuCheckboxItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
