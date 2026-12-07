import { describe, expect, it } from "vitest";
import { getCurrency, getCurrencySymbol } from "./currencies";

describe("getCurrency", () => {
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
