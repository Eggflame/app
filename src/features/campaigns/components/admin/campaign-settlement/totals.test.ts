import { describe, expect, it } from "vitest";
import { makeInvoice } from "./fixtures";
import { buildSettlementTotals } from "./totals";

describe("buildSettlementTotals", () => {
  it("sums line item amounts into the subtotal", () => {
    expect(
      buildSettlementTotals(
        [
          { amountCents: 10_000, vatTreatment: "none" },
          { amountCents: 2_500, vatTreatment: "none" },
        ],
        0,
        null,
        "none",
      ).subtotal,
    ).toBe(12_500);
  });

  it("returns zeroes for an empty campaign with no fee and no invoice", () => {
    expect(buildSettlementTotals([], 0, null, "none")).toEqual({
      subtotal: 0,
      invoiceTotal: 0,
    });
  });

  it("adds the platform fee to the subtotal when there is no invoice", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000, vatTreatment: "none" }],
        1_500,
        null,
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("prefers Stripe's amount_due once it is positive", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000, vatTreatment: "none" }],
        1_500,
        makeInvoice({ stripeInvoiceAmountDue: 99_999 }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 99_999 });
  });

  it("falls back to subtotal + fee when amount_due is 0 (unfinalized draft)", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000, vatTreatment: "none" }],
        1_500,
        makeInvoice({ stripeInvoiceAmountDue: 0 }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("falls back to subtotal + fee when amount_due is null", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000, vatTreatment: "none" }],
        1_500,
        makeInvoice({ stripeInvoiceAmountDue: null }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 11_500 });
  });

  it("falls back to subtotal + fee for a negative amount_due", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000, vatTreatment: "none" }],
        0,
        makeInvoice({ stripeInvoiceAmountDue: -500 }),
        "none",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 10_000 });
  });

  it("keeps the subtotal independent of the invoice amount", () => {
    const totals = buildSettlementTotals(
      [
        { amountCents: 1, vatTreatment: "none" },
        { amountCents: 2, vatTreatment: "none" },
        { amountCents: 3, vatTreatment: "none" },
      ],
      0,
      makeInvoice({ stripeInvoiceAmountDue: 50_000 }),
      "none",
    );
    expect(totals.subtotal).toBe(6);
    expect(totals.invoiceTotal).toBe(50_000);
  });

  it("adds 21% brand VAT to the fallback total for a Dutch brand", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000, vatTreatment: "none" }],
        1_500,
        null,
        "nl_vat",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 13_915 });
  });

  it("prefers Stripe's amount_due over the brand-VAT fallback once it is positive", () => {
    expect(
      buildSettlementTotals(
        [{ amountCents: 10_000, vatTreatment: "none" }],
        1_500,
        makeInvoice({ stripeInvoiceAmountDue: 99_999 }),
        "nl_vat",
      ),
    ).toEqual({ subtotal: 10_000, invoiceTotal: 99_999 });
  });
});
