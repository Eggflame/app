import type { EnrichedInvoice } from "@/features/invoices/db";
import { type Cents, sumCents } from "@/lib/money";

export const OUTSTANDING_INVOICE_STATUSES = ["draft", "open"] as const;

export const OUTSTANDING_INVOICES_HREF = `/admin/invoices?status=${OUTSTANDING_INVOICE_STATUSES.join(",")}`;

type InvoiceAmountFacts = Pick<EnrichedInvoice, "status" | "amountDue"> & {
  campaign: Pick<EnrichedInvoice["campaign"], "totalCents">;
};

/**
 * Stripe reports `amount_due = 0` on a draft until it is finalized, so a
 * draft falls back to the campaign total.
 */
export function invoiceListAmountCents(
  invoice: InvoiceAmountFacts,
): number | null {
  return invoice.status === "draft" && !invoice.amountDue
    ? invoice.campaign.totalCents
    : invoice.amountDue;
}

export function isOutstandingInvoice(invoice: { status: string }): boolean {
  return OUTSTANDING_INVOICE_STATUSES.some(
    (status) => status === invoice.status,
  );
}

export type OutstandingInvoicesSummary = {
  count: number;
  total: Cents;
  currency: string;
  otherCurrencies: number;
};

/**
 * Drafts count towards `count` but never the total: Stripe fills `amount_due`
 * as soon as a draft item exists, so it is not money anyone owes yet.
 * Amounts in different currencies are never added. The summary names the
 * currency with the largest total and counts the others.
 */
export function summarizeOutstandingInvoices(
  invoices: (InvoiceAmountFacts & { currency: string })[],
): OutstandingInvoicesSummary {
  const outstanding = invoices.filter(isOutstandingInvoice);
  const totalsByCurrency = new Map<string, Cents>();
  for (const invoice of outstanding) {
    if (invoice.status === "draft" || invoice.amountDue === null) continue;
    const currency = invoice.currency.toUpperCase();
    totalsByCurrency.set(
      currency,
      sumCents(totalsByCurrency.get(currency) ?? sumCents(), invoice.amountDue),
    );
  }
  let currency = "EUR";
  let total = sumCents();
  let first = true;
  for (const [candidate, candidateTotal] of totalsByCurrency) {
    if (first || candidateTotal > total) {
      currency = candidate;
      total = candidateTotal;
      first = false;
    }
  }
  return {
    count: outstanding.length,
    total,
    currency,
    otherCurrencies: Math.max(0, totalsByCurrency.size - 1),
  };
}
