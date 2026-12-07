import type {
  ColumnFiltersState,
  ColumnVisibilityState,
  SortingState,
} from "@tanstack/react-table";
import { z } from "zod";

export interface StoredTableState {
  sorting?: SortingState;
  columnFilters?: ColumnFiltersState;
  columnVisibility?: ColumnVisibilityState;
}

export interface TableDefaults {
  sorting: SortingState;
  columnFilters: ColumnFiltersState;
  columnVisibility: ColumnVisibilityState;
}

export interface UrlFilterColumn {
  id: string;
  options?: string[];
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const storedStateSchema = z.object({
  sorting: z.array(z.object({ id: z.string(), desc: z.boolean() })).optional(),
  columnFilters: z
    .array(
      z.object({
        id: z.string(),
        value: z.union([z.string(), z.array(z.string())]),
      }),
    )
    .optional(),
  columnVisibility: z.record(z.string(), z.boolean()).optional(),
});

export function mergeSorting(
  defaultSorting: SortingState,
  stored: SortingState | undefined,
  columnIds: ReadonlySet<string>,
): SortingState {
  if (stored === undefined) return defaultSorting;
  const valid = stored.filter((sort) => columnIds.has(sort.id));
  if (valid.length === 0 && stored.length > 0) return defaultSorting;
  return valid;
}

export function mergeColumnVisibility(
  defaultVisibility: ColumnVisibilityState,
  stored: ColumnVisibilityState | undefined,
  columnIds: ReadonlySet<string>,
): ColumnVisibilityState {
  if (stored === undefined) return defaultVisibility;
  return Object.fromEntries(
    Object.entries(stored).filter(([id]) => columnIds.has(id)),
  );
}

export function mergeColumnFilters(
  defaultFilters: ColumnFiltersState,
  stored: ColumnFiltersState | undefined,
  urlFilters: ColumnFiltersState,
  columnIds: ReadonlySet<string>,
): ColumnFiltersState {
  const base =
    stored === undefined
      ? defaultFilters
      : stored.filter((filter) => columnIds.has(filter.id));
  if (urlFilters.length === 0) return base;
  const overriddenIds = new Set(urlFilters.map((filter) => filter.id));
  const kept = base.filter((filter) => !overriddenIds.has(filter.id));
  const applied = urlFilters.filter((filter) => columnIds.has(filter.id));
  return [...kept, ...applied];
}

export function mergePersistedTableState(
  defaults: TableDefaults,
  stored: StoredTableState | null,
  urlColumnFilters: ColumnFiltersState,
  columnIds: ReadonlySet<string>,
): TableDefaults {
  return {
    sorting: mergeSorting(defaults.sorting, stored?.sorting, columnIds),
    columnFilters: mergeColumnFilters(
      defaults.columnFilters,
      stored?.columnFilters,
      urlColumnFilters,
      columnIds,
    ),
    columnVisibility: mergeColumnVisibility(
      defaults.columnVisibility,
      stored?.columnVisibility,
      columnIds,
    ),
  };
}

export function parseUrlColumnFilters(
  searchParams: URLSearchParams,
  columns: UrlFilterColumn[],
): ColumnFiltersState {
  const filters: ColumnFiltersState = [];
  for (const { id, options } of columns) {
    const raw = searchParams.get(id);
    if (!raw) continue;
    const value = options
      ? raw.split(",").filter((token) => options.includes(token))
      : raw;
    if (value.length > 0) filters.push({ id, value });
  }
  return filters;
}

export function toUrlColumnFilters(
  filterColumnIds: string[],
  filters: ColumnFiltersState,
): Record<string, string | null> {
  return Object.fromEntries(
    filterColumnIds.map((id) => {
      const value = filters.find((filter) => filter.id === id)?.value;
      return [id, value ? String(value) || null : null];
    }),
  );
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

export function readStoredTableState(
  key: string,
  storage?: StorageLike,
): StoredTableState | null {
  const resolved = resolveStorage(storage);
  if (!resolved) return null;
  let raw: string | null;
  try {
    raw = resolved.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const parsed = storedStateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeStoredTableState(
  key: string,
  state: StoredTableState,
  storage?: StorageLike,
): void {
  const resolved = resolveStorage(storage);
  if (!resolved) return;
  try {
    resolved.setItem(key, JSON.stringify(state));
  } catch {}
}

export function clearStoredTableState(
  key: string,
  storage?: StorageLike,
): void {
  const resolved = resolveStorage(storage);
  if (!resolved) return;
  try {
    resolved.removeItem(key);
  } catch {}
}
