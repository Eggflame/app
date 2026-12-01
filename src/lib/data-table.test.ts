import type { ColumnFiltersState } from "@tanstack/react-table";
import { describe, expect, it } from "vitest";
import { dataTableConfig } from "@/config/data-table";
import type { FilterVariant } from "@/types/data-table";
import {
  FLEXIBLE_COLUMN_MIN_WIDTH,
  getColumnWidthStyle,
  getDefaultFilterOperator,
  getFilterOperators,
  getFixedTableMinWidth,
  getMobileColumnClassName,
  isTableFiltered,
} from "./data-table";

describe("getFilterOperators", () => {
  const cases: [FilterVariant, { label: string; value: string }[]][] = [
    ["text", dataTableConfig.textOperators],
    ["number", dataTableConfig.numericOperators],
    ["range", dataTableConfig.numericOperators],
    ["date", dataTableConfig.dateOperators],
    ["dateRange", dataTableConfig.dateOperators],
    ["boolean", dataTableConfig.booleanOperators],
    ["select", dataTableConfig.selectOperators],
    ["multiSelect", dataTableConfig.multiSelectOperators],
  ];

  it.each(cases)("maps %s to its operator list", (variant, expected) => {
    expect(getFilterOperators(variant)).toBe(expected);
  });

  it("covers every configured filter variant", () => {
    expect(cases.map(([variant]) => variant)).toEqual([
      ...dataTableConfig.filterVariants,
    ]);
  });

  it("shares the numeric list between number and range", () => {
    expect(getFilterOperators("range")).toBe(getFilterOperators("number"));
  });

  it("shares the date list between date and dateRange", () => {
    expect(getFilterOperators("dateRange")).toBe(getFilterOperators("date"));
  });

  it("falls back to the text operators for an unknown variant", () => {
    expect(getFilterOperators("bogus" as FilterVariant)).toBe(
      dataTableConfig.textOperators,
    );
  });

  it("never returns an empty list for any configured variant", () => {
    for (const variant of dataTableConfig.filterVariants) {
      expect(getFilterOperators(variant).length).toBeGreaterThan(0);
    }
  });
});

describe("getDefaultFilterOperator", () => {
  const cases: [FilterVariant, string][] = [
    ["text", "iLike"],
    ["number", "eq"],
    ["range", "eq"],
    ["date", "eq"],
    ["dateRange", "eq"],
    ["boolean", "eq"],
    ["select", "eq"],
    ["multiSelect", "inArray"],
  ];

  it.each(cases)("returns the first operator for %s", (variant, expected) => {
    expect(getDefaultFilterOperator(variant)).toBe(expected);
  });

  it("returns iLike for an unknown variant - the text fallback list wins", () => {
    expect(getDefaultFilterOperator("bogus" as FilterVariant)).toBe("iLike");
  });
});

describe("isTableFiltered", () => {
  const noFilters: ColumnFiltersState = [];
  const defaultStatusFilter: ColumnFiltersState = [
    { id: "status", value: ["draft", "active"] },
  ];

  it("is not filtered with no initial filters and no search", () => {
    expect(
      isTableFiltered({
        columnFilters: noFilters,
        initialColumnFilters: noFilters,
        globalFilter: "",
        canGlobalFilter: true,
      }),
    ).toBe(false);
  });

  it("is not filtered when the column filters still match the default (campaigns' draft/active)", () => {
    expect(
      isTableFiltered({
        columnFilters: [{ id: "status", value: ["active", "draft"] }],
        initialColumnFilters: defaultStatusFilter,
        globalFilter: "",
        canGlobalFilter: true,
      }),
    ).toBe(false);
  });

  it("is filtered once the column filters diverge from the default", () => {
    expect(
      isTableFiltered({
        columnFilters: [{ id: "status", value: ["completed"] }],
        initialColumnFilters: defaultStatusFilter,
        globalFilter: "",
        canGlobalFilter: true,
      }),
    ).toBe(true);
  });

  it("is filtered when a filter is added on top of no initial filters", () => {
    expect(
      isTableFiltered({
        columnFilters: [{ id: "name", value: "Acme" }],
        initialColumnFilters: noFilters,
        globalFilter: "",
        canGlobalFilter: true,
      }),
    ).toBe(true);
  });

  it("is filtered by a search box miss even with unchanged column filters", () => {
    expect(
      isTableFiltered({
        columnFilters: defaultStatusFilter,
        initialColumnFilters: defaultStatusFilter,
        globalFilter: "no matches",
        canGlobalFilter: true,
      }),
    ).toBe(true);
  });

  it("ignores a global filter value when the table has no search box", () => {
    expect(
      isTableFiltered({
        columnFilters: noFilters,
        initialColumnFilters: noFilters,
        globalFilter: "leftover",
        canGlobalFilter: false,
      }),
    ).toBe(false);
  });

  it("treats a missing global filter the same as an empty one", () => {
    expect(
      isTableFiltered({
        columnFilters: noFilters,
        initialColumnFilters: noFilters,
        canGlobalFilter: true,
      }),
    ).toBe(false);
  });
});

describe("getFixedTableMinWidth", () => {
  it("gives every unsized column a floor so it cannot shrink to nothing", () => {
    const deliverables = [
      {},
      {},
      { size: 140 },
      { size: 112 },
      { size: 104 },
      { size: 120 },
      { size: 100 },
    ];
    expect(getFixedTableMinWidth(deliverables)).toBe(
      576 + 2 * FLEXIBLE_COLUMN_MIN_WIDTH,
    );
  });

  it("uses a column's own minimum when it declares one", () => {
    expect(getFixedTableMinWidth([{ minSize: 240 }, { size: 100 }])).toBe(340);
  });

  it("prefers the fixed size over the minimum", () => {
    expect(getFixedTableMinWidth([{ size: 56, minSize: 240 }])).toBe(56);
  });
});

describe("getMobileColumnClassName", () => {
  it("hides a column below md only when it opts in", () => {
    expect(getMobileColumnClassName({ hideOnMobile: true })).toBe(
      "max-md:hidden",
    );
    expect(getMobileColumnClassName({})).toBeUndefined();
    expect(getMobileColumnClassName(undefined)).toBeUndefined();
  });
});

describe("getColumnWidthStyle", () => {
  it("uses the desktop size on a phone unless the column has a mobile size", () => {
    expect(getColumnWidthStyle(140, undefined)).toEqual({
      "--col-w": "140px",
      "--col-w-m": "140px",
    });
    expect(getColumnWidthStyle(250, 120)).toEqual({
      "--col-w": "250px",
      "--col-w-m": "120px",
    });
  });

  it("sets no width on a flexible column", () => {
    expect(getColumnWidthStyle(undefined, undefined)).toEqual({});
  });
});
