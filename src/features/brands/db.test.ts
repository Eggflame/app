import { describe, expect, it } from "vitest";
import { deriveOpenInvoicesSummary } from "@/features/brands/db";

describe("deriveOpenInvoicesSummary", () => {
  it("counts and totals only open and uncollectible invoices", () => {
    const summary = deriveOpenInvoicesSummary([
      {
        stripeInvoiceStatus: "open",
        stripeInvoiceAmountDue: 120000,
        stripeInvoiceAmountPaid: 0,
      },
      {
        stripeInvoiceStatus: "uncollectible",
        stripeInvoiceAmountDue: 5000,
        stripeInvoiceAmountPaid: 1000,
      },
      {
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmountDue: 90000,
        stripeInvoiceAmountPaid: 90000,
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
        stripeInvoiceAmountDue: 10000,
        stripeInvoiceAmountPaid: 4000,
      },
    ]);

    expect(summary).toEqual({ count: 1, totalCents: 6000 });
  });

  it("returns a zero summary when there are no invoices", () => {
    expect(deriveOpenInvoicesSummary([])).toEqual({ count: 0, totalCents: 0 });
  });
});
