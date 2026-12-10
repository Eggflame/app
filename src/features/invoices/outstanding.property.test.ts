import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asCents } from "@/lib/money";
import {
  OUTSTANDING_INVOICES_HREF,
  summarizeOutstandingInvoices,
} from "./outstanding";

const RUNS = { numRuns: 300 };

const listStatuses = new URL(
  OUTSTANDING_INVOICES_HREF,
  "http://localhost",
).searchParams
  .get("status")
  ?.split(",");

const invoiceOf = (status: fc.Arbitrary<string>) =>
  fc.record({
    status,
    amountDue: fc
      .option(fc.integer({ min: 0, max: 100_000_000 }), { nil: null })
      .map((cents) => asCents(cents)),
    currency: fc.constantFrom("eur", "EUR", "usd", "Usd", "gbp", "chf"),
    campaign: fc.record({
      totalCents: fc
        .integer({ min: 0, max: 100_000_000 })
        .map((cents) => asCents(cents)),
    }),
  });

const anyInvoice = invoiceOf(
  fc.constantFrom("draft", "open", "paid", "void", "uncollectible"),
);
const draft = invoiceOf(fc.constant("draft"));

type Invoice = { status: string; amountDue: number | null; currency: string };

function openTotalsByCurrency(invoices: Invoice[]) {
  const totals = new Map<string, number>();
  for (const invoice of invoices) {
    if (invoice.status !== "open" || invoice.amountDue === null) continue;
    const currency = invoice.currency.toUpperCase();
    totals.set(currency, (totals.get(currency) ?? 0) + invoice.amountDue);
  }
  return totals;
}

describe("outstanding invoices summary", () => {
  it("counts exactly the invoices the outstanding list link shows", () => {
    fc.assert(
      fc.property(fc.array(anyInvoice, { maxLength: 30 }), (invoices) => {
        const shown = invoices.filter((invoice) =>
          listStatuses?.includes(invoice.status),
        );
        expect(summarizeOutstandingInvoices(invoices).count).toBe(shown.length);
      }),
      RUNS,
    );
  });

  it("totals only open invoices, in the named currency alone, which holds the largest total", () => {
    fc.assert(
      fc.property(fc.array(anyInvoice, { maxLength: 30 }), (invoices) => {
        const summary = summarizeOutstandingInvoices(invoices);
        const totals = openTotalsByCurrency(invoices);

        if (totals.size === 0) {
          expect(summary).toMatchObject({
            total: 0,
            currency: "EUR",
            otherCurrencies: 0,
          });
          return;
        }
        expect(summary.total).toBe(totals.get(summary.currency));
        for (const total of totals.values()) {
          expect(summary.total).toBeGreaterThanOrEqual(total);
        }
        expect(summary.otherCurrencies).toBe(totals.size - 1);
      }),
      RUNS,
    );
  });

  it("never moves the total for a draft, whatever Stripe reports as due", () => {
    fc.assert(
      fc.property(
        fc.array(anyInvoice, { maxLength: 20 }),
        fc.array(
          fc.tuple(draft, fc.nat()).filter(([d]) => d.amountDue !== null),
          { minLength: 1, maxLength: 10 },
        ),
        (invoices, drafts) => {
          const withDrafts = [...invoices];
          for (const [invoice, at] of drafts) {
            withDrafts.splice(at % (withDrafts.length + 1), 0, invoice);
          }

          const before = summarizeOutstandingInvoices(invoices);
          const after = summarizeOutstandingInvoices(withDrafts);

          expect(after).toEqual({
            ...before,
            count: before.count + drafts.length,
          });
        },
      ),
      RUNS,
    );
  });
});
