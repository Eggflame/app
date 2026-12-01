import type { EnrichedInvoice } from "@/features/invoices/db";

export const OUTSTANDING_INVOICE_STATUSES = ["draft", "open"] as const;

export const OUTSTANDING_INVOICES_HREF = `/admin/invoices?status=${OUTSTANDING_INVOICE_STATUSES.join(",")}`;

type InvoiceAmountFacts = Pick<EnrichedInvoice, "status" | "amountDue"> & {
  campaign: Pick<EnrichedInvoice["campaign"], "totalCents">;
};

/**
 * Stripe reports `amount_due = 0` on a draft until it is finalized, so a
 * draft falls back to the campaign total.
 */
export function invoiceListAmountCents(invoice: InvoiceAmountFacts): number {
  return invoice.status === "draft" && invoice.amountDue === 0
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
  total: number;
  currency: string;
  otherCurrencies: number;
};

/**
 * Amounts in different currencies are never added. The summary names the
 * currency with the largest total and counts the others.
 */
export function summarizeOutstandingInvoices(
  invoices: (InvoiceAmountFacts & { currency: string })[],
): OutstandingInvoicesSummary {
  const outstanding = invoices.filter(isOutstandingInvoice);
  const totalsByCurrency = new Map<string, number>();
  for (const invoice of outstanding) {
    const currency = invoice.currency.toUpperCase();
    totalsByCurrency.set(
      currency,
      (totalsByCurrency.get(currency) ?? 0) + invoiceListAmountCents(invoice),
    );
  }
  let currency = "EUR";
  let total = 0;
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
