import type { ColumnFiltersState, SortingState } from "@tanstack/react-table";
import { describe, expect, it } from "vitest";
import {
  clearStoredTableState,
  mergeColumnFilters,
  mergeColumnVisibility,
  mergePersistedTableState,
  mergeSorting,
  parseUrlColumnFilters,
  readStoredTableState,
  writeStoredTableState,
} from "./table-persistence";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("mergeSorting", () => {
  const columnIds = new Set(["name", "status"]);
  const defaultSorting: SortingState = [{ id: "name", desc: false }];

  it("uses defaults when nothing is stored", () => {
    expect(mergeSorting(defaultSorting, undefined, columnIds)).toEqual(
      defaultSorting,
    );
  });

  it("uses the stored sort when it targets a live column", () => {
    const stored: SortingState = [{ id: "status", desc: true }];
    expect(mergeSorting(defaultSorting, stored, columnIds)).toEqual(stored);
  });

  it("falls back to defaults when every stored column is stale", () => {
    const stored: SortingState = [{ id: "removedColumn", desc: true }];
    expect(mergeSorting(defaultSorting, stored, columnIds)).toEqual(
      defaultSorting,
    );
  });

  it("drops only the stale entries when mixed with a live column", () => {
    const stored: SortingState = [
      { id: "status", desc: true },
      { id: "removedColumn", desc: false },
    ];
    expect(mergeSorting(defaultSorting, stored, columnIds)).toEqual([
      { id: "status", desc: true },
    ]);
  });

  it("respects an explicitly empty stored sort", () => {
    expect(mergeSorting(defaultSorting, [], columnIds)).toEqual([]);
  });
});

describe("mergeColumnVisibility", () => {
  const columnIds = new Set(["name", "status"]);
  const defaultVisibility = { status: false };

  it("uses defaults when nothing is stored", () => {
    expect(
      mergeColumnVisibility(defaultVisibility, undefined, columnIds),
    ).toEqual(defaultVisibility);
  });

  it("drops entries for columns the table no longer has", () => {
    const stored = { status: true, removedColumn: false };
    expect(mergeColumnVisibility(defaultVisibility, stored, columnIds)).toEqual(
      { status: true },
    );
  });
});

describe("mergeColumnFilters", () => {
  const columnIds = new Set(["status", "name"]);
  const defaultFilters: ColumnFiltersState = [
    { id: "status", value: ["draft", "active"] },
  ];

  it("uses defaults when nothing is stored and no URL filters apply", () => {
    expect(
      mergeColumnFilters(defaultFilters, undefined, [], columnIds),
    ).toEqual(defaultFilters);
  });

  it("uses stored filters over defaults", () => {
    const stored: ColumnFiltersState = [{ id: "status", value: ["completed"] }];
    expect(mergeColumnFilters(defaultFilters, stored, [], columnIds)).toEqual(
      stored,
    );
  });

  it("drops stored filters for columns the table no longer has", () => {
    const stored: ColumnFiltersState = [
      { id: "removedColumn", value: "x" },
      { id: "name", value: "Acme" },
    ];
    expect(mergeColumnFilters(defaultFilters, stored, [], columnIds)).toEqual([
      { id: "name", value: "Acme" },
    ]);
  });

  it("lets a URL filter override the stored value for that column", () => {
    const stored: ColumnFiltersState = [{ id: "status", value: ["completed"] }];
    const url: ColumnFiltersState = [
      { id: "status", value: ["draft", "open"] },
    ];
    expect(mergeColumnFilters(defaultFilters, stored, url, columnIds)).toEqual([
      { id: "status", value: ["draft", "open"] },
    ]);
  });

  it("adds a URL filter for a column with no stored value", () => {
    const url: ColumnFiltersState = [{ id: "name", value: "Acme" }];
    expect(
      mergeColumnFilters(defaultFilters, undefined, url, columnIds),
    ).toEqual([...defaultFilters, { id: "name", value: "Acme" }]);
  });

  it("ignores a URL filter for a column the table no longer has", () => {
    const url: ColumnFiltersState = [{ id: "removedColumn", value: "x" }];
    expect(
      mergeColumnFilters(defaultFilters, undefined, url, columnIds),
    ).toEqual(defaultFilters);
  });
});

describe("mergePersistedTableState", () => {
  const columnIds = new Set(["status", "name"]);
  const defaults = {
    sorting: [{ id: "name", desc: false }],
    columnFilters: [{ id: "status", value: ["draft", "active"] }],
    columnVisibility: { name: true },
  };

  it("applies stored state and lets a URL filter win for that visit (defaults, stored, url order)", () => {
    const stored = {
      sorting: [{ id: "status", desc: true }],
      columnFilters: [{ id: "status", value: ["completed"] }],
      columnVisibility: { name: false },
    };
    const urlFilters: ColumnFiltersState = [
      { id: "status", value: ["draft", "open"] },
    ];

    expect(
      mergePersistedTableState(defaults, stored, urlFilters, columnIds),
    ).toEqual({
      sorting: [{ id: "status", desc: true }],
      columnFilters: [{ id: "status", value: ["draft", "open"] }],
      columnVisibility: { name: false },
    });
  });

  it("falls back to defaults for every field when nothing is stored and no URL filters apply", () => {
    expect(mergePersistedTableState(defaults, null, [], columnIds)).toEqual(
      defaults,
    );
  });

  it("drops stale stored columns across sorting, filters and visibility at once", () => {
    const stored = {
      sorting: [{ id: "removedColumn", desc: true }],
      columnFilters: [{ id: "removedColumn", value: "x" }],
      columnVisibility: { removedColumn: false, name: false },
    };

    expect(mergePersistedTableState(defaults, stored, [], columnIds)).toEqual({
      sorting: defaults.sorting,
      columnFilters: [],
      columnVisibility: { name: false },
    });
  });
});

describe("parseUrlColumnFilters", () => {
  it("splits a multi-select column's value on commas", () => {
    const params = new URLSearchParams("status=draft,open");
    expect(
      parseUrlColumnFilters(params, [{ id: "status", multiSelect: true }]),
    ).toEqual([{ id: "status", value: ["draft", "open"] }]);
  });

  it("keeps a single-value column as a plain string", () => {
    const params = new URLSearchParams("name=Acme");
    expect(
      parseUrlColumnFilters(params, [{ id: "name", multiSelect: false }]),
    ).toEqual([{ id: "name", value: "Acme" }]);
  });

  it("skips columns absent from the URL", () => {
    const params = new URLSearchParams("");
    expect(
      parseUrlColumnFilters(params, [{ id: "status", multiSelect: true }]),
    ).toEqual([]);
  });
});

describe("stored table state read/write", () => {
  it("round-trips through storage", () => {
    const storage = createMemoryStorage();
    const state = {
      sorting: [{ id: "name", desc: true }],
      columnFilters: [{ id: "status", value: ["draft"] }],
      columnVisibility: { name: false },
    };
    writeStoredTableState("admin-table:test", state, storage);
    expect(readStoredTableState("admin-table:test", storage)).toEqual(state);
  });

  it("returns null when nothing is stored", () => {
    const storage = createMemoryStorage();
    expect(readStoredTableState("admin-table:test", storage)).toBeNull();
  });

  it("returns null for malformed JSON instead of throwing", () => {
    const storage = createMemoryStorage();
    storage.setItem("admin-table:test", "not json");
    expect(readStoredTableState("admin-table:test", storage)).toBeNull();
  });

  it("returns null when a getItem call throws", () => {
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
      removeItem: () => {},
    };
    expect(readStoredTableState("admin-table:test", storage)).toBeNull();
  });

  it("clears a stored entry", () => {
    const storage = createMemoryStorage();
    writeStoredTableState("admin-table:test", { sorting: [] }, storage);
    clearStoredTableState("admin-table:test", storage);
    expect(readStoredTableState("admin-table:test", storage)).toBeNull();
  });

  it("swallows a setItem failure instead of throwing", () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota exceeded");
      },
      removeItem: () => {},
    };
    expect(() =>
      writeStoredTableState("admin-table:test", { sorting: [] }, storage),
    ).not.toThrow();
  });
});
