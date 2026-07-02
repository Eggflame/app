import type { InvoiceSummary, SettlementRow } from "./types";

export type SettlementTotals = {
  /** Sum of line item amounts, in campaign currency. */
  subtotal: number;
  /** What the brand owes: Stripe's amount_due when known, else subtotal + platform fee. */
  invoiceTotal: number;
};

export function buildSettlementTotals(
  rows: Pick<SettlementRow, "amountCents">[],
  platformFeeAmount: number,
  invoice: InvoiceSummary | null,
): SettlementTotals {
  const subtotal = rows.reduce((sum, r) => sum + r.amountCents, 0);
  const invoiceTotal =
    invoice?.stripeInvoiceAmountDue && invoice.stripeInvoiceAmountDue > 0
      ? invoice.stripeInvoiceAmountDue
      : subtotal + platformFeeAmount;
  return { subtotal, invoiceTotal };
}
