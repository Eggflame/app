import type { BrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  campaignInvoiceTotals,
  vatCents,
} from "@/features/campaigns/invoice-totals";
import type { InvoiceSummary, SettlementRow } from "./types";

export type SettlementTotals = {
  /** Sum of line item amounts, in campaign currency. */
  subtotal: number;
  /** What the brand owes: Stripe's amount_due when known, else subtotal + platform fee + brand VAT. */
  invoiceTotal: number;
};

export function buildSettlementTotals(
  rows: Pick<SettlementRow, "amountCents" | "vatTreatment">[],
  platformFeeAmount: number,
  invoice: InvoiceSummary | null,
  brandVatTreatment: BrandVatTreatment,
): SettlementTotals {
  const totals = campaignInvoiceTotals({
    lines: rows.map((r) => ({
      amountCents: r.amountCents,
      vatTreatment: r.vatTreatment,
    })),
    platformFeeAmount,
  });
  const totalWithBrandVat =
    totals.total + vatCents(totals.total, brandVatTreatment);
  const invoiceTotal =
    invoice?.stripeInvoiceAmountDue && invoice.stripeInvoiceAmountDue > 0
      ? invoice.stripeInvoiceAmountDue
      : totalWithBrandVat;
  return { subtotal: totals.subtotal, invoiceTotal };
}
