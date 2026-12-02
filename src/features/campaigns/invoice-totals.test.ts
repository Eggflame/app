import { describe, expect, it } from "vitest";
import {
  campaignInvoiceTotals,
  grossCents,
  netFromGrossCents,
  vatCents,
} from "./invoice-totals";

describe("vatCents", () => {
  it("charges 21% on nl_vat, rounded to the nearest cent", () => {
    expect(vatCents(1, "nl_vat")).toBe(0);
    expect(vatCents(33, "nl_vat")).toBe(7);
    expect(vatCents(100_000, "nl_vat")).toBe(21_000);
  });

  it("is zero for every other treatment", () => {
    expect(vatCents(100_000, "none")).toBe(0);
    expect(vatCents(100_000, "reverse_charge")).toBe(0);
    expect(vatCents(100_000, "nl_vat_inclusive")).toBe(0);
  });
});

describe("grossCents", () => {
  it("adds VAT on top of net for nl_vat", () => {
    expect(grossCents(100_000, "nl_vat")).toBe(121_000);
  });

  it("equals the net amount for every other treatment", () => {
    expect(grossCents(100_000, "none")).toBe(100_000);
    expect(grossCents(100_000, "nl_vat_inclusive")).toBe(100_000);
  });
});

describe("netFromGrossCents", () => {
  it("decomposes a VAT-inclusive gross amount into its net amount", () => {
    expect(netFromGrossCents(121_000)).toBe(100_000);
    expect(netFromGrossCents(1)).toBe(1);
    expect(netFromGrossCents(33)).toBe(27);
    expect(netFromGrossCents(100)).toBe(83);
  });
});

describe("campaignInvoiceTotals", () => {
  it("excludes creator VAT from the total for mixed treatments", () => {
    const totals = campaignInvoiceTotals({
      lines: [
        { amountCents: 10_000, vatTreatment: "nl_vat" },
        { amountCents: 5_000, vatTreatment: "none" },
      ],
      platformFeeAmount: 1_500,
    });

    expect(totals).toEqual({
      subtotal: 15_000,
      platformFee: 1_500,
      total: 16_500,
    });
  });

  it("does not bill creator VAT to the brand", () => {
    const totals = campaignInvoiceTotals({
      lines: [
        { amountCents: 150_000, vatTreatment: "nl_vat" },
        { amountCents: 150_000, vatTreatment: "nl_vat" },
      ],
      platformFeeAmount: 49_500,
    });

    expect(totals.total).toBe(349_500);
  });

  it("returns zeroes for an empty line list", () => {
    expect(campaignInvoiceTotals({ lines: [], platformFeeAmount: 0 })).toEqual({
      subtotal: 0,
      platformFee: 0,
      total: 0,
    });
  });
});
