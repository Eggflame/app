import { describe, expect, it } from "vitest";
import { CURRENCIES, getCurrency, getCurrencySymbol } from "./currencies";

describe("CURRENCIES", () => {
  it("is sorted by code and free of duplicates", () => {
    const codes = CURRENCIES.map((c) => c.code);
    expect(codes).toEqual([...codes].sort((a, b) => a.localeCompare(b)));
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("includes the currencies the app bills in", () => {
    const codes = CURRENCIES.map((c) => c.code);
    expect(codes).toContain("EUR");
    expect(codes).toContain("USD");
    expect(codes).toContain("GBP");
  });
});

describe("getCurrency", () => {
  it("looks up a known code", () => {
    expect(getCurrency("EUR")?.code).toBe("EUR");
  });

  it("upper-cases the lookup key", () => {
    expect(getCurrency("eur")?.code).toBe("EUR");
    expect(getCurrency("eUr")?.code).toBe("EUR");
  });

  it("returns undefined for an unknown code", () => {
    expect(getCurrency("ZZZ")).toBeUndefined();
    expect(getCurrency("")).toBeUndefined();
  });
});

describe("getCurrencySymbol", () => {
  it("returns the symbol for a known code", () => {
    expect(getCurrencySymbol("EUR")).toBe("€");
    expect(getCurrencySymbol("USD")).toBe("$");
  });

  it("resolves lowercase input against the uppercase table", () => {
    expect(getCurrencySymbol("eur")).toBe("€");
    expect(getCurrencySymbol("usd")).toBe("$");
  });

  it("falls back to the code itself when unknown, in the caller's original casing", () => {
    expect(getCurrencySymbol("ZZZ")).toBe("ZZZ");
    expect(getCurrencySymbol("zzz")).toBe("zzz");
    expect(getCurrencySymbol("")).toBe("");
  });
});
