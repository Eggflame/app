import { describe, expect, it } from "vitest";
import { formatDateCellText } from "./date-cell";

describe("formatDateCellText", () => {
  it("returns empty string for nullish/undefined input (the placeholder trigger)", () => {
    expect(formatDateCellText(undefined)).toBe("");
    expect(formatDateCellText(null)).toBe("");
  });

  it("forwards the locale to formatDate", () => {
    const iso = "2026-03-15T00:00:00Z";
    const enUS = formatDateCellText(iso, "en-US", { timeZone: "UTC" });
    const deDE = formatDateCellText(iso, "de-DE", { timeZone: "UTC" });
    expect(enUS).not.toBe("");
    expect(deDE).not.toBe("");
    expect(enUS).not.toBe(deDE);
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
