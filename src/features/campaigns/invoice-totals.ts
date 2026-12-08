import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  deriveVatTreatment,
  type VatTreatment,
} from "@/features/self-billed-invoices/vat-treatment";
import { MAX_AMOUNT_CENTS, toMajor } from "@/lib/money";

export const NL_VAT_RATE_PERCENT = 21;

export const NL_VAT_INCLUSIVE_LABEL = `incl. ${NL_VAT_RATE_PERCENT}% VAT`;

export function vatCents(netCents: number, treatment: VatTreatment): number {
  if (treatment !== "nl_vat") return 0;
  // biome-ignore lint/plugin: VAT percentage of a cents amount, not a unit conversion
  return Math.round((netCents * NL_VAT_RATE_PERCENT) / 100);
}

export function grossCents(netCents: number, treatment: VatTreatment): number {
  return netCents + vatCents(netCents, treatment);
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
  return {
    subtotal,
    platformFee: platformFeeAmount,
    total: subtotal + platformFeeAmount,
  };
}

export function invoiceTotalLimitMessage(campaign: {
  brand: Parameters<typeof deriveBrandVatTreatment>[0];
  lineItems: Parameters<typeof invoiceLineFromLineItem>[0][];
  platformFeeAmount: number;
}): string | null {
  const { total } = campaignInvoiceTotals({
    lines: campaign.lineItems.map(invoiceLineFromLineItem),
    platformFeeAmount: campaign.platformFeeAmount,
  });
  return chargedLimitMessage(total, deriveBrandVatTreatment(campaign.brand));
}

export function chargedLimitMessage(
  netTotalCents: number,
  treatment: VatTreatment,
): string | null {
  return grossCents(netTotalCents, treatment) > MAX_AMOUNT_CENTS
    ? `Invoice total can be at most ${toMajor(MAX_AMOUNT_CENTS).toLocaleString("en-US")}`
    : null;
}
