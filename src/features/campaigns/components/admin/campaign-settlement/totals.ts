import type { BrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  campaignInvoiceTotals,
  grossCents,
} from "@/features/campaigns/invoice-totals";
import { asCents, type Cents } from "@/lib/money";
import type { InvoiceSummary, SettlementRow } from "./types";

export type SettlementTotals = {
  /** Sum of line item amounts, in campaign currency. */
  subtotal: Cents;
  /** What the brand owes: Stripe's amount_due when known, else subtotal + platform fee + brand VAT. */
  invoiceTotal: Cents;
};

export function buildSettlementTotals(
  rows: Pick<SettlementRow, "amountCents" | "vatTreatment">[],
  platformFeeAmount: Cents,
  invoice: Pick<InvoiceSummary, "stripeInvoiceAmountDue"> | null,
  brandVatTreatment: BrandVatTreatment,
): SettlementTotals {
  const totals = campaignInvoiceTotals({
    lines: rows.map((r) => ({
      amountCents: r.amountCents,
      vatTreatment: r.vatTreatment,
    })),
    platformFeeAmount,
  });
  const totalWithBrandVat = grossCents(totals.total, brandVatTreatment);
  const invoiceTotal =
    invoice?.stripeInvoiceAmountDue && invoice.stripeInvoiceAmountDue > 0
      ? asCents(invoice.stripeInvoiceAmountDue)
      : totalWithBrandVat;
  return { subtotal: totals.subtotal, invoiceTotal };
}
