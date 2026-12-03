import { describe, expect, it } from "vitest";

import { COUNTRIES, getCountry } from "./countries";

describe("countries", () => {
  it("derives the flag from the ISO-2 code", () => {
    expect(getCountry("NL")?.flag).toBe("🇳🇱");
    expect(getCountry("BQ")?.flag).toBe("🇧🇶");
  });

  it("looks up codes case-insensitively", () => {
    expect(getCountry("nl")).toEqual({
      code: "NL",
      name: "Netherlands",
      flag: "🇳🇱",
    });
  });

  it("returns undefined for an unknown code", () => {
    expect(getCountry("ZZ")).toBeUndefined();
  });

  it("is sorted by name with unique codes", () => {
    const names = COUNTRIES.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
  });
});
