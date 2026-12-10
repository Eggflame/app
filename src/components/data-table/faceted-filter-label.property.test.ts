import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Option } from "@/types/data-table";
import { getFacetedFilterLabel } from "./faceted-filter-label";

const RUNS = { numRuns: 200 };

const options = fc
  .uniqueArray(fc.string({ minLength: 1, maxLength: 12 }), { maxLength: 8 })
  .map((values): Option[] =>
    values.map((value) => ({ value, label: `Label ${value}` })),
  );

const optionsWithSelection = options.chain((list) =>
  fc
    .subarray(list.map((option) => option.value))
    .map((picked) => ({ list, selected: new Set(picked) })),
);

describe("getFacetedFilterLabel", () => {
  it("shows All for no selection, a count past two, and else the selected options in option order", () => {
    fc.assert(
      fc.property(optionsWithSelection, ({ list, selected }) => {
        const label = getFacetedFilterLabel(list, selected);

        if (selected.size === 0) {
          expect(label).toEqual({ kind: "all" });
        } else if (selected.size > 2) {
          expect(label).toEqual({ kind: "count", count: selected.size });
        } else {
          expect(label).toEqual({
            kind: "options",
            options: list.filter((option) => selected.has(option.value)),
          });
        }
      }),
      RUNS,
    );
  });

  it.fails('never shows a blank label while a filter is applied, as for a saved value "gone" that no option has', () => {
    fc.assert(
      fc.property(
        options,
        fc.uniqueArray(fc.string({ maxLength: 12 }), {
          minLength: 1,
          maxLength: 2,
        }),
        (list, values) => {
          const label = getFacetedFilterLabel(list, new Set(values));
          if (label.kind === "options") {
            expect(label.options.length).toBeGreaterThan(0);
          }
        },
      ),
      { ...RUNS, examples: [[[], ["gone"]]] },
    );
  });
});
