import { describe, expect, it } from "vitest";
import { buildSettlementTotals } from "./totals";
import type { InvoiceSummary } from "./types";

function makeInvoice(amountDue: number | null): NonNullable<InvoiceSummary> {
  return {
    id: "inv_1",
    stripeInvoiceStatus: "open",
    stripeInvoicePaidAt: null,
    stripeInvoiceDueDate: null,
    stripeInvoiceAmountDue: amountDue,
    stripeDashboardUrl: "https://dashboard.stripe.com/invoices/inv_1",
    currency: "eur",
    createdAt: new Date("2026-07-28T10:00:00Z"),
  };
}

describe("buildSettlementTotals", () => {
  it("sums line item amounts into the subtotal", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000 }, { amountCents: 2_500 }],
        0,
        null,
      ).subtotal,
    ).toBe(12_500);
  });

  it("returns zeroes for an empty campaign with no fee and no invoice", () => {
    expect(buildSettlementTotals([], 0, null)).toEqual({
      subtotal: 0,
      invoiceTotal: 0,
    });
  });

  it("adds the platform fee to the subtotal when there is no invoice", () => {
    expect(
      buildSettlementTotals([{ amountCents: 10_000 }], 1_500, null),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("prefers Stripe's amount_due once it is positive", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000 }],
        1_500,
        makeInvoice(99_999),
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 99_999 });
  });

  it("falls back to subtotal + fee when amount_due is 0 (unfinalized draft)", () => {
    expect(
      buildSettlementTotals([{ amountCents: 10_000 }], 1_500, makeInvoice(0)),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("falls back to subtotal + fee when amount_due is null", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000 }],
        1_500,
        makeInvoice(null),
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("falls back to subtotal + fee for a negative amount_due", () => {
    expect(
      buildSettlementTotals([{ amountCents: 10_000 }], 0, makeInvoice(-500)),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 10_000 });
  });

  it("keeps the subtotal independent of the invoice amount", () => {
    const totals = buildSettlementTotals(
      [{ amountCents: 1 }, { amountCents: 2 }, { amountCents: 3 }],
      0,
      makeInvoice(50_000),
    );
    expect(totals.subtotal).toBe(6);
    expect(totals.invoiceTotal).toBe(50_000);
  });
});
