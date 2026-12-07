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
});

describe("eu_vat", () => {
  const euVat = getTaxIdType("eu_vat");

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
});

describe("TAX_ID_TYPES", () => {
  it("gives every type a non-empty flag", () => {
    expect(TAX_ID_TYPES.filter((t) => t.flag === "")).toEqual([]);
  });
});
