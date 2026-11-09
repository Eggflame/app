import { describe, expect, it } from "vitest";
import { formatCurrency } from "@/lib/format";
import {
  buildBalanceRows,
  computeCurrencySegments,
  unheldReadyTotals,
} from "./balance-segments";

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
    expect(segments.totalCents).toBe(3_000);
  });

  it("keeps totalCents as the real balance (available + pending) even when short", () => {
    const segments = computeCurrencySegments({
      currency: "EUR",
      availableCents: 5_000,
      pendingCents: 0,
      readyCents: 8_000,
    });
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
  it("returns one row per held currency with a balance or releasable payouts, sorted by code", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { USD: 10_000 },
      pendingByCurrency: { EUR: 200 },
      readyByCurrency: { USD: 300 },
    });
    expect(rows.map((r) => r.currency)).toEqual(["EUR", "USD"]);
  });

  it("has no settling notes for held-currency payouts", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { EUR: 10_000, USD: 10_000 },
      pendingByCurrency: {},
      readyByCurrency: { EUR: 3_000, USD: 2_000 },
    });
    expect(rows.map((r) => r.settlingNotes)).toEqual([[], []]);
  });

  it("omits a currency with every amount at zero", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { EUR: 10_000, USD: 0 },
      pendingByCurrency: {},
      readyByCurrency: {},
    });
    expect(rows.map((r) => r.currency)).toEqual(["EUR"]);
  });

  it("exposes each segment in major units with a formatted total", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { EUR: 8_000 },
      pendingByCurrency: { EUR: 2_000 },
      readyByCurrency: { EUR: 3_000 },
    });
    const [row] = rows;
    expect(row.ready.amount).toBe(30);
    expect(row.free.amount).toBe(50);
    expect(row.pending.amount).toBe(20);
    expect(row.totalLabel).toMatch(/100\.00$/);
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

  it("splits the reserved amount into covered ready and short when available falls short", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 5_000 },
      pendingByCurrency: {},
      readyByCurrency: { EUR: 8_000 },
    });
    expect(row.ready.amount).toBe(50);
    expect(row.short.amount).toBe(30);
    expect(row.free.amount).toBe(0);
  });

  it("has no short segment and keeps the full reserved amount in ready when covered", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 8_000 },
      pendingByCurrency: { EUR: 2_000 },
      readyByCurrency: { EUR: 3_000 },
    });
    expect(row.short.amount).toBe(0);
    expect(row.ready.amount).toBe(30);
  });

  it("labels the shortfall when reserved payouts exceed the available balance", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 5_000 },
      pendingByCurrency: {},
      readyByCurrency: { EUR: 8_000 },
    });
    expect(row.shortfallLabel).toMatch(/30\.00 short$/);
  });

  it("has no shortfall label when reserved payouts are covered", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 8_000 },
      pendingByCurrency: { EUR: 2_000 },
      readyByCurrency: { EUR: 3_000 },
    });
    expect(row.shortfallLabel).toBeNull();
  });

  it("folds an unheld payout into the EUR row with its estimate and a note", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { EUR: 200_000 },
      pendingByCurrency: {},
      readyByCurrency: { GBP: 120_000 },
      estimatedReadyCents: { GBP: 140_000 },
    });
    expect(rows.map((r) => r.currency)).toEqual(["EUR"]);
    const [row] = rows;
    expect(row.ready.amount).toBe(1_400);
    expect(row.shortfallLabel).toBeNull();
    expect(row.settlingNotes).toEqual([
      `Includes ${formatCurrency(120_000, "GBP")} in payouts, converted at settlement (estimate)`,
    ]);
  });

  it("shows a EUR shortfall when the EUR balance does not cover the estimate", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 100_000 },
      pendingByCurrency: {},
      readyByCurrency: { GBP: 120_000 },
      estimatedReadyCents: { GBP: 140_000 },
    });
    expect(row.currency).toBe("EUR");
    expect(row.shortfallLabel).toBe(`${formatCurrency(40_000, "EUR")} short`);
  });

  it("adds folded estimates to the held payouts of the same row", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 100_000 },
      pendingByCurrency: {},
      readyByCurrency: { EUR: 50_000, GBP: 10_000 },
      estimatedReadyCents: { GBP: 12_000 },
    });
    expect(row.ready.amount).toBe(620);
  });

  it("lists several unheld currencies in one note", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: { EUR: 100_000 },
      pendingByCurrency: {},
      readyByCurrency: { GBP: 10_000, CHF: 5_000 },
      estimatedReadyCents: { GBP: 12_000, CHF: 5_200 },
    });
    expect(row.settlingNotes).toEqual([
      `Includes ${formatCurrency(5_000, "CHF")} and ${formatCurrency(10_000, "GBP")} in payouts, converted at settlement (estimate)`,
    ]);
  });

  it("leaves a payout out of the amounts and notes it when the estimate failed", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { EUR: 1_000 },
      pendingByCurrency: {},
      readyByCurrency: { GBP: 120_000 },
      estimatedReadyCents: { GBP: null },
    });
    expect(rows.map((r) => r.currency)).toEqual(["EUR"]);
    const [row] = rows;
    expect(row.ready.amount).toBe(0);
    expect(row.short.amount).toBe(0);
    expect(row.shortfallLabel).toBeNull();
    expect(row.settlingNotes).toEqual([
      `Excludes ${formatCurrency(120_000, "GBP")} in payouts, conversion rate unavailable`,
    ]);
  });

  it("treats a missing estimate as a failed lookup", () => {
    const [row] = buildBalanceRows({
      availableByCurrency: {},
      pendingByCurrency: {},
      readyByCurrency: { GBP: 120_000 },
    });
    expect(row.currency).toBe("EUR");
    expect(row.shortfallLabel).toBeNull();
    expect(row.settlingNotes[0]).toMatch(/conversion rate unavailable$/);
  });

  it("never returns a row for an unheld currency held on the balance", () => {
    const rows = buildBalanceRows({
      availableByCurrency: { GBP: 5_000 },
      pendingByCurrency: {},
      readyByCurrency: {},
    });
    expect(rows).toEqual([]);
  });
});

describe("unheldReadyTotals", () => {
  it("returns only unheld currencies, each with the currency it settles in", () => {
    expect(
      unheldReadyTotals({ EUR: 1_000, USD: 2_000, gbp: 3_000, CHF: 0 }),
    ).toEqual([{ currency: "GBP", cents: 3_000, settlesIn: "EUR" }]);
  });
});
