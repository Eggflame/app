import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import {
  invoiceListAmountCents,
  OUTSTANDING_INVOICES_HREF,
  summarizeOutstandingInvoices,
} from "./outstanding";

const invoice = (
  status: string,
  amountDue: number | null,
  currency = "eur",
  campaignTotalCents = 0,
) => ({
  status,
  amountDue: asCents(amountDue),
  currency,
  campaign: { totalCents: asCents(campaignTotalCents) },
});

describe("summarizeOutstandingInvoices", () => {
  it("counts and sums only the statuses its link filters on", () => {
    const summary = summarizeOutstandingInvoices([
      invoice("open", 1_850_000),
      invoice("uncollectible", 275_000),
      invoice("paid", 640_000),
      invoice("void", 100_000),
    ]);
    expect(summary).toEqual({
      count: 1,
      total: 1_850_000,
      currency: "EUR",
      otherCurrencies: 0,
    });
    expect(OUTSTANDING_INVOICES_HREF).toBe("/admin/invoices?status=draft,open");
  });

  it("never adds a draft invoice to the total, whatever Stripe reports as due", () => {
    const summary = summarizeOutstandingInvoices([
      invoice("draft", 50_000, "eur", 50_000),
      invoice("draft", 0, "eur", 30_000),
      invoice("open", 20_000),
    ]);
    expect(summary.count).toBe(3);
    expect(summary.total).toBe(20_000);
  });

  it("never adds amounts in different currencies", () => {
    const summary = summarizeOutstandingInvoices([
      invoice("open", 100_000, "eur"),
      invoice("open", 250_000, "usd"),
      invoice("open", 50_000, "usd"),
      invoice("open", 10_000, "gbp"),
    ]);
    expect(summary).toEqual({
      count: 4,
      total: 300_000,
      currency: "USD",
      otherCurrencies: 2,
    });
  });

  it("adds no currency for an invoice whose amount has not synced", () => {
    expect(
      summarizeOutstandingInvoices([
        invoice("open", null, "eur"),
        invoice("open", 10_000, "usd"),
      ]),
    ).toEqual({ count: 2, total: 10_000, currency: "USD", otherCurrencies: 0 });
  });

  it("reports zero when nothing is outstanding", () => {
    expect(summarizeOutstandingInvoices([invoice("paid", 5_000)])).toEqual({
      count: 0,
      total: 0,
      currency: "EUR",
      otherCurrencies: 0,
    });
  });
});

describe("invoiceListAmountCents", () => {
  it("keeps a real zero on a finalized invoice", () => {
    expect(invoiceListAmountCents(invoice("open", 0, "eur", 50_000))).toBe(0);
  });

  it("shows no amount for an open invoice whose amount has not synced", () => {
    expect(
      invoiceListAmountCents(invoice("open", null, "eur", 50_000)),
    ).toBeNull();
  });

  it("falls back to the campaign total for a draft with no synced amount", () => {
    expect(invoiceListAmountCents(invoice("draft", null, "eur", 50_000))).toBe(
      50_000,
    );
  });
});
