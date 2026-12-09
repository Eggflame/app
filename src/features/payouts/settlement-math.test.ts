import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { netReceivedCents, proportionalSplit } from "./settlement-math";

const netOf = (amounts: {
  receivedCents: number;
  invoiceTotalCents: number;
  invoiceTotalExcludingTaxCents: number;
}) =>
  netReceivedCents({
    receivedCents: asCents(amounts.receivedCents),
    invoiceTotalCents: asCents(amounts.invoiceTotalCents),
    invoiceTotalExcludingTaxCents: asCents(
      amounts.invoiceTotalExcludingTaxCents,
    ),
  });

describe("netReceivedCents", () => {
  it("returns the received amount unchanged when the invoice has no tax", () => {
    expect(
      netOf({
        receivedCents: 11_616,
        invoiceTotalCents: 10_000,
        invoiceTotalExcludingTaxCents: 10_000,
      }),
    ).toBe(11_616);
  });

  it("scales a tax-inclusive amount down to the net and rounds down", () => {
    expect(
      netOf({
        receivedCents: 11_616,
        invoiceTotalCents: 12_100,
        invoiceTotalExcludingTaxCents: 10_000,
      }),
    ).toBe(9_600);
    expect(
      netOf({
        receivedCents: 100,
        invoiceTotalCents: 121,
        invoiceTotalExcludingTaxCents: 100,
      }),
    ).toBe(82);
  });

  it.each([
    [{ receivedCents: 1.5 }, "netReceivedCents: amounts must be integer cents"],
    [
      { invoiceTotalCents: 99.5 },
      "netReceivedCents: amounts must be integer cents",
    ],
    [
      { invoiceTotalExcludingTaxCents: 0.5 },
      "netReceivedCents: amounts must be integer cents",
    ],
    [
      { invoiceTotalCents: 0, invoiceTotalExcludingTaxCents: 0 },
      "netReceivedCents: invoiceTotalCents must be > 0, got 0",
    ],
    [{ receivedCents: -1 }, "netReceivedCents: invalid amount"],
    [{ invoiceTotalExcludingTaxCents: -1 }, "netReceivedCents: invalid amount"],
    [
      { invoiceTotalExcludingTaxCents: 101 },
      "netReceivedCents: invalid amount",
    ],
  ])("refuses %o", (input, message) => {
    expect(() =>
      netOf({
        receivedCents: 100,
        invoiceTotalCents: 100,
        invoiceTotalExcludingTaxCents: 100,
        ...input,
      }),
    ).toThrow(new Error(message));
  });

  it("accepts nothing received and an invoice that is all tax", () => {
    expect(
      netOf({
        receivedCents: 0,
        invoiceTotalCents: 100,
        invoiceTotalExcludingTaxCents: 100,
      }),
    ).toBe(0);
    expect(
      netOf({
        receivedCents: 100,
        invoiceTotalCents: 100,
        invoiceTotalExcludingTaxCents: 0,
      }),
    ).toBe(0);
  });
});

describe("proportionalSplit", () => {
  it("matched-currency passthrough: received == brandTotal collapses to identity", () => {
    expect(
      proportionalSplit({
        receivedCents: asCents(10_000),
        brandInvoiceTotalCents: asCents(10_000),
        lineItemBrandAmountCents: asCents(3_333),
      }),
    ).toBe(3_333);
  });

  it("unmatched-currency, single line item: returns the full received amount", () => {
    expect(
      proportionalSplit({
        receivedCents: asCents(9_200),
        brandInvoiceTotalCents: asCents(10_000),
        lineItemBrandAmountCents: asCents(10_000),
      }),
    ).toBe(9_200);
  });

  it("unmatched-currency, multi-line: splits proportionally and rounds each part down", () => {
    expect(
      proportionalSplit({
        receivedCents: asCents(9_200),
        brandInvoiceTotalCents: asCents(10_000),
        lineItemBrandAmountCents: asCents(3_333),
      }),
    ).toBe(3_066);
    expect(
      proportionalSplit({
        receivedCents: asCents(9_200),
        brandInvoiceTotalCents: asCents(10_000),
        lineItemBrandAmountCents: asCents(3_334),
      }),
    ).toBe(3_067);
  });

  it("rounds a half cent down, so the leftover cent stays on the platform", () => {
    expect(
      proportionalSplit({
        receivedCents: asCents(1),
        brandInvoiceTotalCents: asCents(2),
        lineItemBrandAmountCents: asCents(1),
      }),
    ).toBe(0);
  });

  it("rounding drift across line items is bounded by the received cap", () => {
    const received = 9_201;
    const total = 9_999;
    const a = proportionalSplit({
      receivedCents: asCents(received),
      brandInvoiceTotalCents: asCents(total),
      lineItemBrandAmountCents: asCents(3_333),
    });
    const b = proportionalSplit({
      receivedCents: asCents(received),
      brandInvoiceTotalCents: asCents(total),
      lineItemBrandAmountCents: asCents(3_333),
    });
    const c = proportionalSplit({
      receivedCents: asCents(received),
      brandInvoiceTotalCents: asCents(total),
      lineItemBrandAmountCents: asCents(3_333),
    });
    expect([a, b, c]).toEqual([3_067, 3_067, 3_067]);
    expect(a + b + c).toBe(9_201);
  });

  it("two equal lines and 80.01 received pay out 40.00 each, never 80.02", () => {
    const part = proportionalSplit({
      receivedCents: asCents(8_001),
      brandInvoiceTotalCents: asCents(10_000),
      lineItemBrandAmountCents: asCents(5_000),
    });
    expect(part).toBe(4_000);
    expect(part + part).toBeLessThanOrEqual(8_001);
  });

  function randomSplits(count: number) {
    let seed = 428;
    const next = (max: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4_294_967_296) * max);
    };
    return Array.from({ length: count }, () => {
      const lines = Array.from(
        { length: 1 + next(8) },
        () => 1 + next(500_000),
      );
      const fee = next(2) === 0 ? 0 : next(200_000);
      const total = lines.reduce((sum, line) => sum + line, fee);
      const received = next(2 * total);
      const parts = lines.map((line) =>
        proportionalSplit({
          receivedCents: asCents(received),
          brandInvoiceTotalCents: asCents(total),
          lineItemBrandAmountCents: asCents(line),
        }),
      );
      return { lines, fee, total, received, parts };
    });
  }

  it("the parts never add up to more than was received", () => {
    for (const split of randomSplits(5_000)) {
      const paid = split.parts.reduce((sum, part) => sum + part, 0);
      expect(paid, JSON.stringify(split)).toBeLessThanOrEqual(split.received);
    }
  });

  it("each part is within 1 cent of its exact proportional share", () => {
    for (const { lines, total, received, parts } of randomSplits(5_000)) {
      parts.forEach((part, i) => {
        const exactTimesTotal = received * lines[i];
        expect(Math.abs(part * total - exactTimesTotal)).toBeLessThan(total);
      });
    }
  });

  it("rounds down exactly when the product of two amounts is past float precision", () => {
    expect(
      proportionalSplit({
        receivedCents: asCents(200_000_002),
        brandInvoiceTotalCents: asCents(200_000_001),
        lineItemBrandAmountCents: asCents(200_000_000),
      }),
    ).toBe(200_000_000);
  });

  it.each([
    [
      { receivedCents: asCents(100.5) },
      "proportionalSplit: amounts must be integer cents",
    ],
    [
      { receivedCents: asCents(Number.NaN) },
      "proportionalSplit: amounts must be integer cents",
    ],
    [
      { brandInvoiceTotalCents: asCents(99.5) },
      "proportionalSplit: amounts must be integer cents",
    ],
    [
      { lineItemBrandAmountCents: asCents(0.5) },
      "proportionalSplit: amounts must be integer cents",
    ],
    [
      { brandInvoiceTotalCents: asCents(0) },
      "proportionalSplit: brandInvoiceTotalCents must be > 0, got 0",
    ],
    [
      { brandInvoiceTotalCents: asCents(-100) },
      "proportionalSplit: brandInvoiceTotalCents must be > 0, got -100",
    ],
    [{ receivedCents: asCents(-1) }, "proportionalSplit: negative amount"],
    [
      { lineItemBrandAmountCents: asCents(-1) },
      "proportionalSplit: negative amount",
    ],
  ])("refuses %o", (input, message) => {
    expect(() =>
      proportionalSplit({
        receivedCents: asCents(100),
        brandInvoiceTotalCents: asCents(100),
        lineItemBrandAmountCents: asCents(50),
        ...input,
      }),
    ).toThrow(new Error(message));
  });

  it("splits nothing received into nothing", () => {
    expect(
      proportionalSplit({
        receivedCents: asCents(0),
        brandInvoiceTotalCents: asCents(100),
        lineItemBrandAmountCents: asCents(50),
      }),
    ).toBe(0);
  });
});
