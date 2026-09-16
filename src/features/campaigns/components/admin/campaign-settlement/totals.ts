import { campaignInvoiceTotals } from "@/features/campaigns/invoice-totals";
import type { InvoiceSummary, SettlementRow } from "./types";

export type SettlementTotals = {
  /** Sum of line item amounts, in campaign currency. */
  subtotal: number;
  /** What the brand owes: Stripe's amount_due when known, else subtotal + platform fee. */
  invoiceTotal: number;
};

export function buildSettlementTotals(
  rows: Pick<SettlementRow, "amountCents" | "vatTreatment">[],
  platformFeeAmount: number,
  invoice: InvoiceSummary | null,
): SettlementTotals {
  const totals = campaignInvoiceTotals({
    lines: rows.map((r) => ({
      amountCents: r.amountCents,
      vatTreatment: r.vatTreatment,
    })),
    platformFeeAmount,
  });
  const invoiceTotal =
    invoice?.stripeInvoiceAmountDue && invoice.stripeInvoiceAmountDue > 0
      ? invoice.stripeInvoiceAmountDue
      : totals.total;
  return { subtotal: totals.subtotal, invoiceTotal };
}
