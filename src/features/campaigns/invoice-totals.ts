import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";

const NL_VAT_RATE_PERCENT = 21;

/**
 * VAT owed on top of a line's net amount. Only `nl_vat` (Dutch business
 * creators once #308 lands) charges VAT on top of the agreed amount; every
 * other treatment settles at the net amount, so VAT is 0.
 */
export function vatCents(netCents: number, treatment: VatTreatment): number {
  if (treatment !== "nl_vat") return 0;
  return Math.round((netCents * NL_VAT_RATE_PERCENT) / 100);
}

export type InvoiceLine = {
  amountCents: number;
  vatTreatment: VatTreatment;
};

export type CampaignInvoiceTotals = {
  /** Sum of line item amounts, before VAT. */
  subtotal: number;
  /** Sum of per-line VAT, per each line's creator VAT treatment. */
  creatorVat: number;
  /** Echoes the input platform fee. */
  platformFee: number;
  /** subtotal + creatorVat + platformFee: what the brand invoice totals. */
  total: number;
};

/**
 * Single source of truth for the brand invoice total: line amounts, each
 * line's VAT (per its creator's treatment), and the platform fee. Activation,
 * settlement, and admin totals all derive from this so a later VAT change
 * only needs to change `vatCents`.
 */
export function campaignInvoiceTotals({
  lines,
  platformFeeAmount,
}: {
  lines: InvoiceLine[];
  platformFeeAmount: number;
}): CampaignInvoiceTotals {
  const subtotal = lines.reduce((sum, line) => sum + line.amountCents, 0);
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
