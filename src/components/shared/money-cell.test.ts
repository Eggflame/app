import { describe, expect, it } from "vitest";
import { formatMoneyCellText, hasAmbiguousCurrencySymbols } from "./money-cell";

describe("hasAmbiguousCurrencySymbols", () => {
  it("is false for a single currency, however many rows", () => {
    expect(hasAmbiguousCurrencySymbols(["EUR", "EUR", "EUR"])).toBe(false);
  });

  it("is false for an empty or single-row column", () => {
    expect(hasAmbiguousCurrencySymbols([])).toBe(false);
    expect(hasAmbiguousCurrencySymbols(["USD"])).toBe(false);
  });

  it("is false when currencies mix but their symbols already differ", () => {
    // "€" vs. "$" already disambiguate EUR from USD, no code cue needed.
    expect(hasAmbiguousCurrencySymbols(["EUR", "USD"])).toBe(false);
  });

  it("is true once two currencies would render with the same symbol", () => {
    // USD and CAD both render as "$".
    expect(hasAmbiguousCurrencySymbols(["USD", "CAD"])).toBe(true);
  });

  it("compares case-insensitively (lowercase and uppercase are the same currency)", () => {
    expect(hasAmbiguousCurrencySymbols(["eur", "EUR"])).toBe(false);
    expect(hasAmbiguousCurrencySymbols(["usd", "CAD"])).toBe(true);
  });
});

describe("formatMoneyCellText", () => {
  it("forwards to formatCurrency with the given locale", () => {
    expect(formatMoneyCellText(123456, "EUR", "de-DE")).toMatch(/1\.234,56/);
    expect(formatMoneyCellText(123456, "EUR", "en-US")).toBe("€1,234.56");
  });
});
