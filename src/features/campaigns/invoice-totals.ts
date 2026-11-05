import {
  deriveVatTreatment,
  type VatTreatment,
} from "@/features/self-billed-invoices/vat-treatment";

export const NL_VAT_RATE_PERCENT = 21;

export const NL_VAT_INCLUSIVE_LABEL = `incl. ${NL_VAT_RATE_PERCENT}% VAT`;

export function vatCents(netCents: number, treatment: VatTreatment): number {
  if (treatment !== "nl_vat") return 0;
  return Math.round((netCents * NL_VAT_RATE_PERCENT) / 100);
}

export function grossCents(netCents: number, treatment: VatTreatment): number {
  return netCents + vatCents(netCents, treatment);
}

export function netFromGrossCents(grossAmountCents: number): number {
  return Math.round((grossAmountCents * 100) / (100 + NL_VAT_RATE_PERCENT));
}

export function invoiceIncludesVat(invoice: {
  stripeInvoiceTax: number | null;
}): boolean {
  return (invoice.stripeInvoiceTax ?? 0) > 0;
}

export type InvoiceLine = {
  amountCents: number;
  vatTreatment: VatTreatment;
};

export type CampaignInvoiceTotals = {
  subtotal: number;
  creatorVat: number;
  platformFee: number;
  total: number;
};

export function invoiceLineFromLineItem(item: {
  amount: number;
  creator: { taxIdTypes: string[]; taxCountry: string | null } | null;
}): InvoiceLine {
  return {
    amountCents: item.amount,
    vatTreatment: deriveVatTreatment(item.creator ?? {}),
  };
}

export function lineItemsSubtotalCents(
  lines: { amountCents: number }[],
): number {
  return lines.reduce((sum, line) => sum + line.amountCents, 0);
}

export function campaignInvoiceTotals({
  lines,
  platformFeeAmount,
}: {
  lines: InvoiceLine[];
  platformFeeAmount: number;
}): CampaignInvoiceTotals {
  const subtotal = lineItemsSubtotalCents(lines);
  const creatorVat = lines.reduce(
    (sum, line) => sum + vatCents(line.amountCents, line.vatTreatment),
    0,
  );
  return {
    subtotal,
    creatorVat,
    platformFee: platformFeeAmount,
    total: subtotal + creatorVat + platformFeeAmount,
  };
}
