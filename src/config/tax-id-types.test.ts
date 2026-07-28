import { describe, expect, it } from "vitest";
import { countryTaxIdMap, getTaxIdType, TAX_ID_TYPES } from "./tax-id-types";

describe("getTaxIdType", () => {
  it("returns undefined for an unknown code", () => {
    expect(getTaxIdType("zz_vat")).toBeUndefined();
    expect(getTaxIdType("")).toBeUndefined();
  });

  it("is case sensitive, unlike the currency lookup", () => {
    expect(getTaxIdType("EU_VAT")).toBeUndefined();
  });

  it("derives a human label by upper-casing the code", () => {
    expect(getTaxIdType("eu_vat")?.label).toBe("EU VAT");
    expect(getTaxIdType("us_ein")?.label).toBe("US EIN");
    expect(getTaxIdType("ca_gst_hst")?.label).toBe("CA GST HST");
  });
});

describe("eu_vat", () => {
  const euVat = getTaxIdType("eu_vat");

  it("carries the EU flag rather than a country flag", () => {
    expect(euVat?.flag).toBe("🇪🇺");
  });

  it("accumulates every country whose map entry lists eu_vat", () => {
    const expected = [...countryTaxIdMap.entries()]
      .filter(([, codes]) => codes.includes("eu_vat"))
      .map(([country]) => country);
    expect(euVat?.countries).toEqual(expected);
    expect(euVat?.countries.length).toBeGreaterThan(20);
  });

  it("includes countries where eu_vat is not the only option", () => {
    expect(euVat?.countries).toContain("ES");
    expect(euVat?.countries).toContain("HU");
    expect(euVat?.countries).toContain("SI");
  });

  it("omits Bulgaria, which the map assigns bg_uic instead of eu_vat", () => {
    expect(euVat?.countries).not.toContain("BG");
    expect(countryTaxIdMap.get("BG")).toEqual(["bg_uic"]);
  });
});

describe("country-specific types", () => {
  it("resolves the US flag for us_ein from the code prefix", () => {
    const usEin = getTaxIdType("us_ein");
    expect(usEin?.countries).toEqual(["US"]);
    expect(usEin?.flag).toBe("🇺🇸");
  });

  it("resolves flags for other prefixed codes", () => {
    expect(getTaxIdType("gb_vat")?.flag).toBe("🇬🇧");
    expect(getTaxIdType("au_abn")?.flag).toBe("🇦🇺");
    expect(getTaxIdType("bg_uic")?.flag).toBe("🇧🇬");
  });
});

describe("TAX_ID_TYPES", () => {
  it("is sorted by code and covers every code in the country map", () => {
    const codes = TAX_ID_TYPES.map((t) => t.code);
    expect(codes).toEqual([...codes].sort((a, b) => a.localeCompare(b)));
    expect(new Set(codes).size).toBe(codes.length);

    const allCodes = new Set([...countryTaxIdMap.values()].flat());
    expect(new Set(codes)).toEqual(allCodes);
  });

  it("gives every type a non-empty flag", () => {
    expect(TAX_ID_TYPES.filter((t) => t.flag === "")).toEqual([]);
  });
});
