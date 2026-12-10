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
