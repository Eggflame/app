import type { Option } from "@/types/data-table";

export const ALL_LABEL = "All";

export type FacetedFilterLabel =
  | { kind: "all" }
  | { kind: "options"; options: Option[] }
  | { kind: "count"; count: number };

export function getFacetedFilterLabel(
  options: Option[],
  selectedValues: ReadonlySet<string>,
): FacetedFilterLabel {
  if (selectedValues.size === 0) return { kind: "all" };
  if (selectedValues.size > 2) {
    return { kind: "count", count: selectedValues.size };
  }
  const known = new Set(options.map((option) => option.value));
  const unknown = [...selectedValues]
    .filter((value) => !known.has(value))
    .map((value): Option => ({ value, label: value }));
  return {
    kind: "options",
    options: [
      ...options.filter((option) => selectedValues.has(option.value)),
      ...unknown,
    ],
  };
}
