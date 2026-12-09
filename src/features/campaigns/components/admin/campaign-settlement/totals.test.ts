import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import { makeInvoice } from "./fixtures";
import { buildSettlementTotals } from "./totals";

describe("buildSettlementTotals", () => {
  it("adds the platform fee to the subtotal when there is no invoice", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: asCents(10_000), vatTreatment: "none" }],
        asCents(1_500),
        null,
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("prefers Stripe's amount_due once it is positive", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: asCents(10_000), vatTreatment: "none" }],
        asCents(1_500),
        makeInvoice({ stripeInvoiceAmountDue: asCents(99_999) }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 99_999 });
  });

  it("falls back to subtotal + fee when amount_due is 0 (unfinalized draft)", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: asCents(10_000), vatTreatment: "none" }],
        asCents(1_500),
        makeInvoice({ stripeInvoiceAmountDue: asCents(0) }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("falls back to subtotal + fee when amount_due is null", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: asCents(10_000), vatTreatment: "none" }],
        asCents(1_500),
        makeInvoice({ stripeInvoiceAmountDue: null }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("falls back to subtotal + fee for a negative amount_due", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: asCents(10_000), vatTreatment: "none" }],
        asCents(0),
        makeInvoice({ stripeInvoiceAmountDue: asCents(-500) }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 10_000 });
  });

  it("keeps the subtotal independent of the invoice amount", () => {
    const totals = buildSettlementTotals(
      [
        { amountCents: asCents(1), vatTreatment: "none" },
        { amountCents: asCents(2), vatTreatment: "none" },
        { amountCents: asCents(3), vatTreatment: "none" },
      ],
      asCents(0),
      makeInvoice({ stripeInvoiceAmountDue: asCents(50_000) }),
      "none",
    );
    expect(totals.subtotal).toBe(6);
    expect(totals.invoiceTotal).toBe(50_000);
  });

  it("adds 21% brand VAT to the fallback total for a Dutch brand", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: asCents(10_000), vatTreatment: "none" }],
        asCents(1_500),
        null,
        "nl_vat",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 13_915 });
  });
});
