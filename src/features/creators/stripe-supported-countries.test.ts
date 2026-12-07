import { describe, expect, it } from "vitest";
import { COUNTRIES } from "@/config/countries";
import {
  STRIPE_CONNECT_COUNTRY_CODES,
  STRIPE_CONNECT_COUNTRY_OPTIONS,
} from "./stripe-supported-countries";

describe("STRIPE_CONNECT_COUNTRY_CODES", () => {
  it("contains no duplicates", () => {
    expect(new Set(STRIPE_CONNECT_COUNTRY_CODES).size).toBe(
      STRIPE_CONNECT_COUNTRY_CODES.length,
    );
  });

  it("is uppercase ISO-3166 alpha-2 to match the country codes", () => {
    for (const code of STRIPE_CONNECT_COUNTRY_CODES) {
      expect(code).toMatch(/^[A-Z]{2}$/);
    }
  });

  it("resolves every code to a real country option (catches typos)", () => {
    const known = new Set(COUNTRIES.map((c) => c.code));
    const unresolved = STRIPE_CONNECT_COUNTRY_CODES.filter(
      (code) => !known.has(code),
    );

    expect(unresolved).toEqual([]);
  });
});

describe("STRIPE_CONNECT_COUNTRY_OPTIONS", () => {
  it("keeps the name-sorted order inherited from COUNTRIES", () => {
    const names = STRIPE_CONNECT_COUNTRY_OPTIONS.map((o) => o.name);

    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});
