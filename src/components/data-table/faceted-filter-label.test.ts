import { describe, expect, it } from "vitest";
import { getFacetedFilterLabel } from "./faceted-filter-label";

const options = [
  { label: "Draft", value: "draft" },
  { label: "Active", value: "active" },
  { label: "Completed", value: "completed" },
];

describe("getFacetedFilterLabel", () => {
  it("returns all when nothing is selected", () => {
    expect(getFacetedFilterLabel(options, new Set())).toEqual({ kind: "all" });
  });

  it("returns the selected option for a single selection", () => {
    expect(getFacetedFilterLabel(options, new Set(["active"]))).toEqual({
      kind: "options",
      options: [options[1]],
    });
  });

  it("returns both options for two selections", () => {
    expect(
      getFacetedFilterLabel(options, new Set(["draft", "completed"])),
    ).toEqual({ kind: "options", options: [options[0], options[2]] });
  });

  it("returns a count for more than two selections", () => {
    expect(
      getFacetedFilterLabel(options, new Set(["draft", "active", "completed"])),
    ).toEqual({ kind: "count", count: 3 });
  });
});
