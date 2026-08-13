import { describe, expect, it } from "vitest";
import { formatMoneyCellText, hasMixedCurrencies } from "./money-cell";

describe("hasMixedCurrencies", () => {
  it("is false for a single currency, however many rows", () => {
    expect(hasMixedCurrencies(["EUR", "EUR", "EUR"])).toBe(false);
  });

  it("is false for an empty or single-row column", () => {
    expect(hasMixedCurrencies([])).toBe(false);
    expect(hasMixedCurrencies(["USD"])).toBe(false);
  });

  it("is true once a second currency appears", () => {
    expect(hasMixedCurrencies(["EUR", "USD"])).toBe(true);
  });

  it("compares case-insensitively (lowercase and uppercase are the same currency)", () => {
    expect(hasMixedCurrencies(["eur", "EUR"])).toBe(false);
    expect(hasMixedCurrencies(["eur", "USD"])).toBe(true);
  });
});

describe("formatMoneyCellText", () => {
  it("forwards to formatCurrency with the given locale", () => {
    expect(formatMoneyCellText(123456, "EUR", "de-DE")).toMatch(/1\.234,56/);
    expect(formatMoneyCellText(123456, "EUR", "en-US")).toBe("€1,234.56");
  });
});
