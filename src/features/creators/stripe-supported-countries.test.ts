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

  it("is uppercase ISO-3166 alpha-2 to match world-countries cca2", () => {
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
  it("has exactly one option per supported code", () => {
    expect(STRIPE_CONNECT_COUNTRY_OPTIONS).toHaveLength(
      STRIPE_CONNECT_COUNTRY_CODES.length,
    );
    expect(new Set(STRIPE_CONNECT_COUNTRY_OPTIONS.map((o) => o.code))).toEqual(
      new Set(STRIPE_CONNECT_COUNTRY_CODES),
    );
  });

  it("carries a non-empty label and flag on every option", () => {
    for (const option of STRIPE_CONNECT_COUNTRY_OPTIONS) {
      expect(option.name.length).toBeGreaterThan(0);
      expect(option.flag.length).toBeGreaterThan(0);
    }
  });

  it("keeps the name-sorted order inherited from COUNTRIES", () => {
    const names = STRIPE_CONNECT_COUNTRY_OPTIONS.map((o) => o.name);

    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("includes well-known Connect markets and excludes unsupported ones", () => {
    const codes = STRIPE_CONNECT_COUNTRY_OPTIONS.map((o) => o.code);

    expect(codes).toContain("US");
    expect(codes).toContain("GB");
    expect(codes).toContain("DE");
    expect(codes).not.toContain("RU");
    expect(codes).not.toContain("CN");
  });
});
