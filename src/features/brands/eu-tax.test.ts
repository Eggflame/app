import { describe, expect, it } from "vitest";
import { EU_COUNTRY_CODES, isEuCountry } from "@/config/eu-countries";
import { EU_TAX_COUNTRY_CODES, isEuTaxCountry } from "./eu-tax";

describe("EU_TAX_COUNTRY_CODES", () => {
  it("holds the 27 EU member states", () => {
    expect(EU_TAX_COUNTRY_CODES.size).toBe(27);
  });

  it("is exactly the same set as EU_COUNTRY_CODES despite the 'EU/EEA' comment", () => {
    expect([...EU_TAX_COUNTRY_CODES].sort()).toEqual(
      [...EU_COUNTRY_CODES].sort(),
    );
  });

  it("excludes the non-EU EEA states the comment hints at", () => {
    for (const code of ["NO", "IS", "LI", "CH", "GB"]) {
      expect(EU_TAX_COUNTRY_CODES.has(code)).toBe(false);
    }
  });
});

describe("isEuTaxCountry", () => {
  it("accepts a member state", () => {
    expect(isEuTaxCountry("NL")).toBe(true);
    expect(isEuTaxCountry("DE")).toBe(true);
  });

  it("upper-cases the input", () => {
    expect(isEuTaxCountry("nl")).toBe(true);
    expect(isEuTaxCountry("nL")).toBe(true);
  });

  it("rejects a non-member state", () => {
    expect(isEuTaxCountry("US")).toBe(false);
    expect(isEuTaxCountry("GB")).toBe(false);
    expect(isEuTaxCountry("NO")).toBe(false);
  });

  it("rejects null, undefined, and empty string", () => {
    expect(isEuTaxCountry(null)).toBe(false);
    expect(isEuTaxCountry(undefined)).toBe(false);
    expect(isEuTaxCountry("")).toBe(false);
  });

  it("does NOT trim, unlike isEuCountry", () => {
    expect(isEuTaxCountry(" NL ")).toBe(false);
    expect(isEuTaxCountry("NL ")).toBe(false);
    expect(isEuCountry(" NL ")).toBe(true);
  });

  it("otherwise agrees with isEuCountry on every code in either set", () => {
    const codes = new Set([...EU_TAX_COUNTRY_CODES, ...EU_COUNTRY_CODES]);
    for (const code of codes) {
      expect(isEuTaxCountry(code)).toBe(isEuCountry(code));
    }
  });
});
