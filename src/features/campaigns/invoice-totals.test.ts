import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { campaignInvoiceTotals, grossCents, vatCents } from "./invoice-totals";

describe("vatCents", () => {
  it("charges 21% on nl_vat, rounded to the nearest cent", () => {
    expect(vatCents(asCents(1), "nl_vat")).toBe(0);
    expect(vatCents(asCents(33), "nl_vat")).toBe(7);
    expect(vatCents(asCents(100_000), "nl_vat")).toBe(21_000);
  });

  it("is zero for every other treatment", () => {
    expect(vatCents(asCents(100_000), "none")).toBe(0);
    expect(vatCents(asCents(100_000), "reverse_charge")).toBe(0);
    expect(vatCents(asCents(100_000), "nl_vat_inclusive")).toBe(0);
  });
});

describe("grossCents", () => {
  it("adds VAT on top of net for nl_vat", () => {
    expect(grossCents(asCents(100_000), "nl_vat")).toBe(121_000);
  });

  it("equals the net amount for every other treatment", () => {
    expect(grossCents(asCents(100_000), "none")).toBe(100_000);
    expect(grossCents(asCents(100_000), "nl_vat_inclusive")).toBe(100_000);
  });
});

describe("campaignInvoiceTotals", () => {
  it("excludes creator VAT from the total for mixed treatments", () => {
    const totals = campaignInvoiceTotals({
      lines: [
        { amountCents: asCents(10_000), vatTreatment: "nl_vat" },
        { amountCents: asCents(5_000), vatTreatment: "none" },
      ],
      platformFeeAmount: asCents(1_500),
    });

    expect(totals).toEqual({
      subtotal: 15_000,
      platformFee: 1_500,
      total: 16_500,
    });
  });
});
