import { describe, expect, it } from "vitest";
import { isEuCountry } from "./eu-countries";

describe("isEuCountry", () => {
  it("returns true for EU member states", () => {
    expect(isEuCountry("DE")).toBe(true);
    expect(isEuCountry("FR")).toBe(true);
    expect(isEuCountry("NL")).toBe(true);
    expect(isEuCountry("IE")).toBe(true);
  });

  it("returns false for non-EU countries", () => {
    expect(isEuCountry("US")).toBe(false);
    expect(isEuCountry("GB")).toBe(false); // UK left the EU
    expect(isEuCountry("CH")).toBe(false); // Switzerland is not in the EU
    expect(isEuCountry("NO")).toBe(false); // Norway is EEA, not EU
    expect(isEuCountry("TR")).toBe(false);
  });

  it("is case-insensitive and trims whitespace", () => {
    expect(isEuCountry("de")).toBe(true);
    expect(isEuCountry("  fr  ")).toBe(true);
    expect(isEuCountry("Nl")).toBe(true);
  });

  it("returns false for nullish or empty input", () => {
    expect(isEuCountry(null)).toBe(false);
    expect(isEuCountry(undefined)).toBe(false);
    expect(isEuCountry("")).toBe(false);
  });
});
