import { describe, expect, it } from "vitest";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatShortDateTime,
} from "./format";

describe("formatCurrency", () => {
  it("divides cents by 100 before rendering (the off-by-100 invariant)", () => {
    expect(formatCurrency(12345, "EUR", "en-US")).toBe("€123.45");
    expect(formatCurrency(100, "EUR", "en-US")).toBe("€1.00");
    expect(formatCurrency(0, "EUR", "en-US")).toBe("€0.00");
  });

  it("accepts a lowercase currency code (uppercases internally)", () => {
    expect(formatCurrency(5000, "usd", "en-US")).toBe("$50.00");
  });

  it("defaults to EUR when currency is omitted", () => {
    expect(formatCurrency(1000, undefined, "en-US")).toBe("€10.00");
  });

  it("respects locale for separators", () => {
    expect(formatCurrency(123456, "EUR", "de-DE")).toMatch(/1\.234,56/);
  });
});

describe("formatDate", () => {
  it("returns empty string for nullish/undefined input", () => {
    expect(formatDate(undefined)).toBe("");
  });

  it("accepts a Date, ISO string, and timestamp", () => {
    const iso = "2026-03-15T00:00:00Z";
    const ts = new Date(iso).getTime();
    const out = formatDate(new Date(iso), { locale: "en-US", timeZone: "UTC" });
    expect(out).not.toBe("");
    expect(formatDate(iso, { locale: "en-US", timeZone: "UTC" })).toBe(out);
    expect(formatDate(ts, { locale: "en-US", timeZone: "UTC" })).toBe(out);
  });

  it("returns empty string when Intl rejects the options (graceful fallback, not a throw)", () => {
    // @ts-expect-error: forcing an invalid Intl option to trigger the catch branch
    expect(formatDate("2026-03-15", { month: "bogus" })).toBe("");
  });
});

describe("formatDateTime", () => {
  it("includes time alongside the date", () => {
    const out = formatDateTime("2026-03-15T14:30:00Z", {
      locale: "en-US",
      timeZone: "UTC",
    });
    expect(out).toMatch(/14:30|2:30/);
  });

  it("returns empty string for undefined input", () => {
    expect(formatDateTime(undefined)).toBe("");
  });
});

describe("formatShortDateTime", () => {
  it("shows month, day, hour and minute without the year", () => {
    expect(
      formatShortDateTime("2026-11-04T11:55:30Z", {
        locale: "en-US",
        timeZone: "UTC",
      }),
    ).toBe("Nov 4, 11:55");
  });

  it("uses a 24-hour clock", () => {
    expect(
      formatShortDateTime("2026-11-04T14:05:00Z", {
        locale: "en-US",
        timeZone: "UTC",
      }),
    ).toBe("Nov 4, 14:05");
  });

  it("returns empty string for undefined input", () => {
    expect(formatShortDateTime(undefined)).toBe("");
  });
});
