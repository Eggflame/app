import { describe, expect, it } from "vitest";
import { stripeDashboardUrl } from "@/config/stripe";
import { buildBalanceRows, computeCurrencySegments } from "./balance-segments";

describe("computeCurrencySegments", () => {
  it("splits available into free and ready when the balance covers it", () => {
    const segments = computeCurrencySegments({
      currency: "EUR",
      availableCents: 10_000,
      pendingCents: 500,
      readyCents: 4_000,
    });
    expect(segments).toEqual({
      currency: "EUR",
      availableCents: 10_000,
      readyCents: 4_000,
      freeCents: 6_000,
      pendingCents: 500,
      totalCents: 10_500,
      shortfallCents: 0,
    });
  });

  it("floors free at zero and reports the gap as a shortfall when ready exceeds available", () => {
    const segments = computeCurrencySegments({
      currency: "USD",
      availableCents: 3_000,
      pendingCents: 0,
      readyCents: 5_000,
    });
    expect(segments.freeCents).toBe(0);
    expect(segments.shortfallCents).toBe(2_000);
    expect(segments.totalCents).toBe(5_000);
  });

  it("has no shortfall when ready exactly matches available", () => {
    const segments = computeCurrencySegments({
      currency: "EUR",
      availableCents: 5_000,
      pendingCents: 0,
      readyCents: 5_000,
    });
    expect(segments.freeCents).toBe(0);
    expect(segments.shortfallCents).toBe(0);
    expect(segments.totalCents).toBe(5_000);
  });

  it("is all zero when nothing is held, pending or releasable", () => {
    const segments = computeCurrencySegments({
      currency: "EUR",
      availableCents: 0,
      pendingCents: 0,
      readyCents: 0,
    });
    expect(segments.totalCents).toBe(0);
    expect(segments.shortfallCents).toBe(0);
  });

  it("counts pending on top of the available/ready split", () => {
    const segments = computeCurrencySegments({
      currency: "EUR",
      availableCents: 0,
      pendingCents: 1_500,
      readyCents: 0,
    });
    expect(segments.totalCents).toBe(1_500);
  });
});

describe("buildBalanceRows", () => {
  it("returns one row per currency held, pending or releasable, sorted by code", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { USD: 10_000 },
      pendingByCurrency: { EUR: 200 },
      readyByCurrency: { GBP: 300 },
    });
    expect(rows.map((r) => r.currency)).toEqual(["EUR", "GBP", "USD"]);
  });

  it("omits a currency with every amount at zero", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { EUR: 10_000, USD: 0 },
      pendingByCurrency: {},
      readyByCurrency: {},
    });
    expect(rows.map((r) => r.currency)).toEqual(["EUR"]);
  });

  it("draws segments proportional to the row total", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { EUR: 8_000 },
      pendingByCurrency: { EUR: 2_000 },
      readyByCurrency: { EUR: 3_000 },
    });
    const [row] = rows;
    expect(row.ready.pct).toBeCloseTo(30);
    expect(row.free.pct).toBeCloseTo(50);
    expect(row.pending.pct).toBeCloseTo(20);
    expect(row.ready.pct + row.free.pct + row.pending.pct).toBeCloseTo(100);
  });

  it("labels each segment with a formatted amount", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 8_000 },
      pendingByCurrency: {},
      readyByCurrency: { EUR: 3_000 },
    });
    expect(row.ready.amountLabel).toMatch(/30\.00$/);
    expect(row.free.amountLabel).toMatch(/50\.00$/);
  });

  it("adds the shortfall legend only when ready exceeds available", () => {
    const [short] = buildBalanceRows({
      availableByCurrency: { EUR: 1_000 },
      pendingByCurrency: {},
      readyByCurrency: { EUR: 4_000 },
    });
    expect(short.shortfallLabel).toBe("€30.00 short");

    const [covered] = buildBalanceRows({
      availableByCurrency: { EUR: 4_000 },
      pendingByCurrency: {},
      readyByCurrency: { EUR: 1_000 },
    });
    expect(covered.shortfallLabel).toBeNull();
  });

  it("adds a convert link only for a USD row with available above zero", () => {
    const [usd] = buildBalanceRows({
      availableByCurrency: { USD: 1 },
      pendingByCurrency: {},
      readyByCurrency: {},
    });
    expect(usd.convertHref).toBe(
      stripeDashboardUrl(
        "/balance/overview?currency=usd&action=currency-conversion",
      ),
    );

    const [eur] = buildBalanceRows({
      availableByCurrency: { EUR: 1 },
      pendingByCurrency: {},
      readyByCurrency: {},
    });
    expect(eur.convertHref).toBeNull();
  });

  it("omits the convert link on a USD row with nothing available even if ready is short", () => {
    const [usd] = buildBalanceRows({
      availableByCurrency: {},
      pendingByCurrency: {},
      readyByCurrency: { USD: 500 },
    });
    expect(usd.convertHref).toBeNull();
  });
});
