import worldCountries from "world-countries";
import { describe, expect, it } from "vitest";

import { COUNTRIES, getCountry } from "./countries";
import {
  CURRENCIES,
  type CurrencyOption,
  getCurrency,
  getCurrencySymbol,
} from "./currencies";

const BQ_FLAG_MISSING_UPSTREAM = "\u{1F1E7}\u{1F1F6}";

const oldCountries = worldCountries
  .map((c) => ({
    code: c.cca2,
    name: c.name.common,
    flag: c.cca2 === "BQ" && c.flag === "" ? BQ_FLAG_MISSING_UPSTREAM : c.flag,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const seen = new Map<string, CurrencyOption>();
for (const country of worldCountries) {
  for (const [code, info] of Object.entries(country.currencies)) {
    if (seen.has(code)) continue;
    seen.set(code, { code, symbol: info.symbol ?? code, name: info.name });
  }
}
const oldCurrencies = Array.from(seen.values()).sort((a, b) =>
  a.code.localeCompare(b.code),
);

const oldCountryByCode = new Map(oldCountries.map((c) => [c.code, c] as const));
const oldCurrencyByCode = new Map(
  oldCurrencies.map((c) => [c.code, c] as const),
);

describe("lean modules match world-countries", () => {
  it("COUNTRIES is deeply equal, in the same order", () => {
    expect(COUNTRIES).toEqual(oldCountries);
  });

  it("CURRENCIES is deeply equal, in the same order", () => {
    expect(CURRENCIES).toEqual(oldCurrencies);
  });

  it("getCountry matches for every code, lowercase and unknown", () => {
    for (const { code } of oldCountries) {
      expect(getCountry(code)).toEqual(oldCountryByCode.get(code));
      expect(getCountry(code.toLowerCase())).toEqual(
        oldCountryByCode.get(code),
      );
    }
    expect(getCountry("ZZ")).toBeUndefined();
  });

  it("getCurrency and getCurrencySymbol match for every code, lowercase and unknown", () => {
    for (const { code, symbol } of oldCurrencies) {
      expect(getCurrency(code)).toEqual(oldCurrencyByCode.get(code));
      expect(getCurrency(code.toLowerCase())).toEqual(
        oldCurrencyByCode.get(code),
      );
      expect(getCurrencySymbol(code)).toBe(symbol);
      expect(getCurrencySymbol(code.toLowerCase())).toBe(symbol);
    }
    expect(getCurrency("ZZZ")).toBeUndefined();
    expect(getCurrencySymbol("ZZZ")).toBe("ZZZ");
  });
});
