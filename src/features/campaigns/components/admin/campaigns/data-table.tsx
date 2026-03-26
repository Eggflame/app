"use client";

import { ChevronDown, ListFilter, Plus, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { parseAsArrayOf, parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import { DataTable } from "@/components/shared/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useEntityModal } from "@/components/shared/entity-modal/entity-modal-provider";
import { type CampaignWithRelations, columns } from "./columns";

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

export function CampaignsDataTable({
  data: initialData,
  brands,
  creators,
}: DataTableProps) {
  const { openModal } = useEntityModal();
  const router = useRouter();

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

  // Toggle helpers for multi-select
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

  const creatorCount = creatorIds.length;
  const brandCount = brandIds.length;
  const statusCount = statuses.length;

  return (
    <DataTable.Root data={filteredData} columns={columns}>
      <DataTable.Toolbar>
        <div className="flex items-center gap-3">
          {/* Search */}
          <div className="relative w-full max-w-xs">
            <Search className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search campaigns..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Separator */}
          <div className="bg-border hidden h-5 w-px sm:block" />

          {/* Filter dropdowns */}
          <div className="flex items-center gap-2">
            <ListFilter className="text-muted-foreground hidden shrink-0 sm:block" />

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
                  <ChevronDown className="ml-1 opacity-50" />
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
                  <ChevronDown className="ml-1 opacity-50" />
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
                  <ChevronDown className="ml-1 opacity-50" />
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

          {/* Column toggle + Add Campaign — pushed right */}
          <div className="ml-auto flex items-center gap-2">
            <DataTable.ColumnToggle />
            <Button size="sm" onClick={() => openModal("campaign")}>
              <Plus data-icon="inline-start" />
              <span className="hidden sm:inline">Add Campaign</span>
            </Button>
          </div>
        </div>

        {/* Active filter badges */}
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
                  <X className="size-3" />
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
      </DataTable.Toolbar>

      <DataTable.Content<CampaignWithRelations>
        onRowClick={(row) => router.push(`/admin/campaigns/${row.id}`)}
        emptyMessage="No campaigns found."
      />
      <DataTable.Pagination />
    </DataTable.Root>
  );
}
