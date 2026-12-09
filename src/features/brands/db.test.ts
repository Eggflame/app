import { describe, expect, it } from "vitest";
import { deriveOpenInvoicesSummary } from "@/features/brands/db";
import { asCents } from "@/lib/money";

describe("deriveOpenInvoicesSummary", () => {
  it("counts and totals only open and uncollectible invoices", () => {
    const summary = deriveOpenInvoicesSummary([
      {
        stripeInvoiceStatus: "open",
        stripeInvoiceAmountDue: asCents(120000),
        stripeInvoiceAmountPaid: asCents(0),
      },
      {
        stripeInvoiceStatus: "uncollectible",
        stripeInvoiceAmountDue: asCents(5000),
        stripeInvoiceAmountPaid: asCents(1000),
      },
      {
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmountDue: asCents(90000),
        stripeInvoiceAmountPaid: asCents(90000),
      },
      {
        stripeInvoiceStatus: "draft",
        stripeInvoiceAmountDue: null,
        stripeInvoiceAmountPaid: null,
      },
    ]);

    expect(summary).toEqual({ count: 2, totalCents: 124000 });
  });

  it("nets out any partial payment on an open invoice", () => {
    const summary = deriveOpenInvoicesSummary([
      {
        stripeInvoiceStatus: "open",
        stripeInvoiceAmountDue: asCents(10000),
        stripeInvoiceAmountPaid: asCents(4000),
      },
    ]);

    expect(summary).toEqual({ count: 1, totalCents: 6000 });
  });

  it("returns a zero summary when there are no invoices", () => {
    expect(deriveOpenInvoicesSummary([])).toEqual({ count: 0, totalCents: 0 });
  });
});
