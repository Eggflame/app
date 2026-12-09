import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  deriveVatTreatment,
  type VatTreatment,
} from "@/features/self-billed-invoices/vat-treatment";
import type { CampaignLineItem, Creator } from "@/generated/prisma/client";
import {
  asCents,
  type Cents,
  MAX_AMOUNT_CENTS,
  roundedShareCents,
  sumCents,
  toMajor,
} from "@/lib/money";

export const NL_VAT_RATE_PERCENT = 21;

export const NL_VAT_INCLUSIVE_LABEL = `incl. ${NL_VAT_RATE_PERCENT}% VAT`;

export function vatCents(netCents: Cents, treatment: VatTreatment): Cents {
  if (treatment !== "nl_vat") return sumCents();
  return roundedShareCents(netCents, NL_VAT_RATE_PERCENT, 100);
}

export function grossCents(netCents: Cents, treatment: VatTreatment): Cents {
  return sumCents(netCents, vatCents(netCents, treatment));
}

export function invoiceIncludesVat(invoice: {
  stripeInvoiceTax: number | null;
}): boolean {
  return (invoice.stripeInvoiceTax ?? 0) > 0;
}

export type InvoiceLine = {
  amountCents: Cents;
  vatTreatment: VatTreatment;
};

export type CampaignInvoiceTotals = {
  subtotal: Cents;
  platformFee: Cents;
  total: Cents;
};

export function invoiceLineFromLineItem(item: {
  amount: Cents;
  creator: { taxIdTypes: string[]; taxCountry: string | null } | null;
}): InvoiceLine {
  return {
    amountCents: item.amount,
    vatTreatment: deriveVatTreatment(item.creator ?? {}),
  };
}

export function storedInvoiceLine(
  item: Pick<CampaignLineItem, "amount"> & {
    creator: Pick<Creator, "taxIdTypes" | "taxCountry"> | null;
  },
): InvoiceLine {
  return invoiceLineFromLineItem({
    amount: asCents(item.amount),
    creator: item.creator,
  });
}

export function lineItemsSubtotalCents(lines: { amountCents: Cents }[]): Cents {
  return sumCents(...lines.map((line) => line.amountCents));
}

export function campaignInvoiceTotals({
  lines,
  platformFeeAmount,
}: {
  lines: InvoiceLine[];
  platformFeeAmount: Cents;
}): CampaignInvoiceTotals {
  const subtotal = lineItemsSubtotalCents(lines);
  return {
    subtotal,
    platformFee: platformFeeAmount,
    total: sumCents(subtotal, platformFeeAmount),
  };
}

export function invoiceTotalLimitMessage({
  brand,
  lines,
  platformFeeAmount,
}: {
  brand: Parameters<typeof deriveBrandVatTreatment>[0];
  lines: InvoiceLine[];
  platformFeeAmount: Cents;
}): string | null {
  const { total } = campaignInvoiceTotals({ lines, platformFeeAmount });
  return chargedLimitMessage(total, deriveBrandVatTreatment(brand));
}

export function chargedLimitMessage(
  netTotalCents: Cents,
  treatment: VatTreatment,
): string | null {
  return grossCents(netTotalCents, treatment) > MAX_AMOUNT_CENTS
    ? `Invoice total can be at most ${toMajor(MAX_AMOUNT_CENTS).toLocaleString("en-US")}`
    : null;
}
