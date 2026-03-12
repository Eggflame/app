"use client";

import {
  flexRender,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns as IconLayoutColumns,
  ListFilter,
  Plus,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsArrayOf, parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Campaign, Organization } from "@/generated/prisma/client";
import { columns } from "./columns";

export type CampaignWithRelations = Campaign & {
  brand: Organization | null;
  creator: Organization | null;
};

interface DataTableProps {
  data: CampaignWithRelations[];
  brands: { id: string; name: string }[];
  creators: { id: string; name: string }[];
}

const STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
];

export function DataTable({
  data: initialData,
  brands,
  creators,
}: DataTableProps) {
  const router = useRouter();
  const [rowSelection, setRowSelection] = React.useState({});
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>({});
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: 10,
  });

  // Filters — URL-synced, shallow (client-side only)
  const [search, setSearch] = useQueryState(
    "q",
    parseAsString.withDefault("").withOptions({ shallow: true }),
  );
  const [creatorIds, setCreatorIds] = useQueryState(
    "creator",
    parseAsArrayOf(parseAsString)
      .withDefault([])
      .withOptions({ shallow: true }),
  );
  const [brandIds, setBrandIds] = useQueryState(
    "brand",
    parseAsArrayOf(parseAsString)
      .withDefault([])
      .withOptions({ shallow: true }),
  );
  const [statuses, setStatuses] = useQueryState(
    "status",
    parseAsArrayOf(parseAsString)
      .withDefault([])
      .withOptions({ shallow: true }),
  );

  // Toggle helpers for multi-select (stable via useCallback)
  const toggleCreator = React.useCallback(
    (id: string) =>
      setCreatorIds((prev) =>
        prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
      ),
    [setCreatorIds],
  );
  const toggleBrand = React.useCallback(
    (id: string) =>
      setBrandIds((prev) =>
        prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
      ),
    [setBrandIds],
  );
  const toggleStatus = React.useCallback(
    (value: string) =>
      setStatuses((prev) =>
        prev.includes(value)
          ? prev.filter((v) => v !== value)
          : [...prev, value],
      ),
    [setStatuses],
  );

  // Client-side filtering
  const filteredData = React.useMemo(() => {
    let result = initialData;
    if (search) {
      const q = search.toLowerCase();
      result = result.filter((r) => r.name.toLowerCase().includes(q));
    }
    if (creatorIds.length > 0) {
      result = result.filter(
        (r) => r.creatorId && creatorIds.includes(r.creatorId),
      );
    }
    if (brandIds.length > 0) {
      result = result.filter((r) => brandIds.includes(r.brandId));
    }
    if (statuses.length > 0) {
      result = result.filter((r) => statuses.includes(r.status));
    }
    return result;
  }, [initialData, search, creatorIds, brandIds, statuses]);

  const table = useReactTable({
    data: filteredData,
    columns,
    state: {
      sorting,
      columnVisibility,
      rowSelection,
      pagination,
    },
    getRowId: (row) => row.id,
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  // Active filter badges
  const hasActiveFilters =
    creatorIds.length > 0 || brandIds.length > 0 || statuses.length > 0;

  const activeFilters = React.useMemo(() => {
    const list: {
      key: string;
      label: string;
      value: string;
      onClear: () => void;
    }[] = [];

    for (const id of creatorIds) {
      const match = creators.find((c) => c.id === id);
      list.push({
        key: `creator-${id}`,
        label: "Creator",
        value: match?.name ?? id,
        onClear: () => toggleCreator(id),
      });
    }
    for (const id of brandIds) {
      const match = brands.find((b) => b.id === id);
      list.push({
        key: `brand-${id}`,
        label: "Brand",
        value: match?.name ?? id,
        onClear: () => toggleBrand(id),
      });
    }
    for (const val of statuses) {
      const match = STATUS_OPTIONS.find((s) => s.value === val);
      list.push({
        key: `status-${val}`,
        label: "Status",
        value: match?.label ?? val,
        onClear: () => toggleStatus(val),
      });
    }

    return list;
  }, [
    creatorIds,
    brandIds,
    statuses,
    creators,
    brands,
    toggleCreator,
    toggleBrand,
    toggleStatus,
  ]);

  const clearAllFilters = () => {
    setCreatorIds([]);
    setBrandIds([]);
    setStatuses([]);
  };

  // Count helpers for trigger labels
  const creatorCount = creatorIds.length;
  const brandCount = brandIds.length;
  const statusCount = statuses.length;

  return (
    <div className="flex w-full flex-col justify-start gap-4">
      {/* ── Toolbar ── */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          {/* Search — far left */}
          <div className="relative w-full max-w-xs">
            <Search className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            <Input
              placeholder="Search campaigns…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Separator */}
          <div className="bg-border hidden h-5 w-px sm:block" />

          {/* Filter dropdowns */}
          <div className="flex items-center gap-2">
            <ListFilter className="text-muted-foreground hidden h-4 w-4 shrink-0 sm:block" />

            {/* Creator */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={!creatorCount}>
                  Creator
                  {creatorCount > 0 && (
                    <Badge variant="outline" className="ml-1.5 px-1.5">
                      {creatorCount}
                    </Badge>
                  )}
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                {creators.map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c.id}
                    checked={creatorIds.includes(c.id)}
                    onCheckedChange={() => toggleCreator(c.id)}
                  >
                    {c.name}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Brand */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={!brandCount}>
                  Brand
                  {brandCount > 0 && (
                    <Badge variant="outline" className="ml-1.5 px-1.5">
                      {brandCount}
                    </Badge>
                  )}
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                {brands.map((b) => (
                  <DropdownMenuCheckboxItem
                    key={b.id}
                    checked={brandIds.includes(b.id)}
                    onCheckedChange={() => toggleBrand(b.id)}
                  >
                    {b.name}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Status */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  Status
                  {statusCount > 0 && (
                    <Badge variant="outline" className="ml-1.5 px-1.5">
                      {statusCount}
                    </Badge>
                  )}
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-40">
                {STATUS_OPTIONS.map((o) => (
                  <DropdownMenuCheckboxItem
                    key={o.value}
                    checked={statuses.includes(o.value)}
                    onCheckedChange={() => toggleStatus(o.value)}
                  >
                    {o.label}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Columns toggle — pushed right */}
          <div className="ml-auto flex gap-2 items-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <IconLayoutColumns className="mr-2 h-4 w-4" />
                  <span className="hidden sm:inline">Columns</span>
                  <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {table
                  .getAllColumns()
                  .filter(
                    (col) =>
                      typeof col.accessorFn !== "undefined" && col.getCanHide(),
                  )
                  .map((col) => (
                    <DropdownMenuCheckboxItem
                      key={col.id}
                      className="capitalize"
                      checked={col.getIsVisible()}
                      onCheckedChange={(v) => col.toggleVisibility(!!v)}
                    >
                      {col.id}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" asChild>
              <Link href="/admin/campaigns/new">
                <Plus className="mr-2 h-4 w-4" />
                <span className="hidden sm:inline">Add Campaign</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* ── Active filter badges ── */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground mr-1 text-xs">
              Filtered by
            </span>
            {activeFilters.map((f) => (
              <Badge
                key={f.key}
                variant="outline"
                className="gap-1.5 pl-2 pr-1 font-normal"
              >
                <span className="text-muted-foreground text-[11px]">
                  {f.label}:
                </span>
                <span className="text-xs">{f.value}</span>
                <button
                  type="button"
                  onClick={f.onClear}
                  className="text-muted-foreground hover:text-foreground hover:bg-muted -mr-0.5 ml-0.5 rounded-sm p-0.5 transition-colors"
                >
                  <X className="h-3 w-3" />
                  <span className="sr-only">Remove {f.label} filter</span>
                </button>
              </Badge>
            ))}
            {activeFilters.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground h-5 px-1.5 text-xs"
                onClick={clearAllFilters}
              >
                Clear all
              </Button>
            )}
          </div>
        )}
      </div>

      {/* ── Table ── */}
      <div className="relative flex flex-col gap-4 overflow-auto">
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader className="bg-muted sticky top-0 z-10">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id} colSpan={header.colSpan}>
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
            <TableBody className="**:data-[slot=table-cell]:first:w-8">
              {table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && "selected"}
                    className="cursor-pointer"
                    onClick={(e) => {
                      const target = e.target as HTMLElement;
                      if (
                        target.closest("button") ||
                        target.closest("input[type=checkbox]") ||
                        target.closest("[role=menuitem]") ||
                        target.closest("a")
                      )
                        return;
                      router.push(`/admin/campaigns/${row.original.id}`);
                    }}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="h-24 text-center"
                  >
                    No campaigns found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* ── Pagination ── */}
        <div className="flex items-center justify-between px-4">
          <div className="text-muted-foreground hidden flex-1 text-sm lg:flex">
            {table.getFilteredSelectedRowModel().rows.length} of{" "}
            {table.getFilteredRowModel().rows.length} row(s) selected.
          </div>
          <div className="flex w-full items-center gap-8 lg:w-fit">
            <div className="hidden items-center gap-2 lg:flex">
              <Select
                value={`${table.getState().pagination.pageSize}`}
                onValueChange={(v) => table.setPageSize(Number(v))}
              >
                <SelectTrigger size="sm" className="w-20">
                  <SelectValue
                    placeholder={table.getState().pagination.pageSize}
                  />
                </SelectTrigger>
                <SelectContent side="top">
                  {[10, 20, 30, 40, 50].map((s) => (
                    <SelectItem key={s} value={`${s}`}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex w-fit items-center justify-center text-sm font-medium">
              Page {table.getState().pagination.pageIndex + 1} of{" "}
              {table.getPageCount()}
            </div>
            <div className="ml-auto flex items-center gap-2 lg:ml-0">
              <Button
                variant="outline"
                className="hidden h-8 w-8 p-0 lg:flex"
                onClick={() => table.setPageIndex(0)}
                disabled={!table.getCanPreviousPage()}
              >
                <span className="sr-only">Go to first page</span>
                <ChevronsLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                className="size-8"
                size="icon"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                <span className="sr-only">Go to previous page</span>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                className="size-8"
                size="icon"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
              >
                <span className="sr-only">Go to next page</span>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                className="hidden size-8 lg:flex"
                size="icon"
                onClick={() => table.setPageIndex(table.getPageCount() - 1)}
                disabled={!table.getCanNextPage()}
              >
                <span className="sr-only">Go to last page</span>
                <ChevronsRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
