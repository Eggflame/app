import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import {
  brandInvoiceDisplayStatus,
  isBrandInvoiceOverdue,
  summarizeUnpaidInvoices,
  toBrandInvoiceRows,
} from "./invoices";

const NOW = new Date("2026-11-11T14:00:00.000Z");

describe("isBrandInvoiceOverdue", () => {
  it("is true when open and due date is before today (UTC)", () => {
    expect(
      isBrandInvoiceOverdue("open", new Date("2026-11-10T23:59:59.000Z"), NOW),
    ).toBe(true);
  });

  it("is false when open and due date is today (UTC)", () => {
    expect(
      isBrandInvoiceOverdue("open", new Date("2026-11-11T00:00:00.000Z"), NOW),
    ).toBe(false);
  });

  it("is false when open and due date is in the future", () => {
    expect(
      isBrandInvoiceOverdue("open", new Date("2026-11-15T00:00:00.000Z"), NOW),
    ).toBe(false);
  });

  it("is false for paid or uncollectible invoices even with past due dates", () => {
    const past = new Date("2026-10-01T00:00:00.000Z");
    expect(isBrandInvoiceOverdue("paid", past, NOW)).toBe(false);
    expect(isBrandInvoiceOverdue("uncollectible", past, NOW)).toBe(false);
  });

  it("is false when due date is null", () => {
    expect(isBrandInvoiceOverdue("open", null, NOW)).toBe(false);
  });
});

describe("brandInvoiceDisplayStatus", () => {
  it("maps overdue, open, paid, and uncollectible", () => {
    expect(
      brandInvoiceDisplayStatus(
        "open",
        new Date("2026-11-07T00:00:00.000Z"),
        NOW,
      ),
    ).toBe("overdue");
    expect(
      brandInvoiceDisplayStatus(
        "open",
        new Date("2026-11-20T00:00:00.000Z"),
        NOW,
      ),
    ).toBe("open");
    expect(brandInvoiceDisplayStatus("paid", null, NOW)).toBe("paid");
    expect(brandInvoiceDisplayStatus("uncollectible", null, NOW)).toBe(
      "uncollectible",
    );
  });
});

describe("summarizeUnpaidInvoices", () => {
  it("sums only unpaid (open) invoices grouped by currency", () => {
    const rows = toBrandInvoiceRows(
      [
        {
          id: "inv_1",
          currency: "eur",
          stripeInvoiceNumber: "EF-0042",
          stripeInvoiceStatus: "open",
          stripeInvoiceAmountDue: asCents(1_850_000),
          stripeInvoiceDueDate: new Date("2026-11-07T00:00:00.000Z"),
          stripeInvoiceFinalizedAt: new Date("2026-10-24T00:00:00.000Z"),
          stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/1",
          campaign: { id: "cmp_1", name: "Vectorbase 2.0 launch" },
        },
        {
          id: "inv_2",
          currency: "EUR",
          stripeInvoiceNumber: "EF-0031",
          stripeInvoiceStatus: "paid",
          stripeInvoiceAmountDue: asCents(640_000),
          stripeInvoiceDueDate: new Date("2026-09-17T00:00:00.000Z"),
          stripeInvoiceFinalizedAt: new Date("2026-08-18T00:00:00.000Z"),
          stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/2",
          campaign: { id: "cmp_2", name: "Vector search webinar" },
        },
        {
          id: "inv_3",
          currency: "EUR",
          stripeInvoiceNumber: "EF-0019",
          stripeInvoiceStatus: "uncollectible",
          stripeInvoiceAmountDue: asCents(275_000),
          stripeInvoiceDueDate: new Date("2026-05-14T00:00:00.000Z"),
          stripeInvoiceFinalizedAt: new Date("2026-04-14T00:00:00.000Z"),
          stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/3",
          campaign: { id: "cmp_3", name: "Spring newsletter placements" },
        },
      ],
      NOW,
    );

    expect(summarizeUnpaidInvoices(rows)).toEqual([
      { currency: "EUR", totalCents: 1_850_000 },
    ]);
  });

  it("returns empty array when nothing is unpaid", () => {
    expect(
      summarizeUnpaidInvoices([
        { isUnpaid: false, amountDueCents: asCents(100_000), currency: "EUR" },
      ]),
    ).toEqual([]);
  });
});
