import { describe, expect, it } from "vitest";
import { formatDateCellText } from "./date-cell";

describe("formatDateCellText", () => {
  it("returns empty string for nullish/undefined input (the placeholder trigger)", () => {
    expect(formatDateCellText(undefined)).toBe("");
    expect(formatDateCellText(null)).toBe("");
  });

  it("merges caller options on top of formatDate's defaults", () => {
    const out = formatDateCellText("2026-03-15T14:30:00Z", "en-US", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(out).toMatch(/14:30|2:30/);
  });
});
