import { describe, expect, it } from "vitest";
import { dataTableConfig } from "@/config/data-table";
import type { FilterVariant } from "@/types/data-table";
import { getDefaultFilterOperator, getFilterOperators } from "./data-table";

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

  it("never falls through to the literal eq branch, since every list is non-empty", () => {
    for (const variant of dataTableConfig.filterVariants) {
      expect(getFilterOperators(variant).length).toBeGreaterThan(0);
    }
  });
});
