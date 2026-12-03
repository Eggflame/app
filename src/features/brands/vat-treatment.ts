import { isEuTaxCountry } from "@/features/brands/eu-tax";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";

export type BrandVatTreatment = Extract<
  VatTreatment,
  "nl_vat" | "reverse_charge" | "none"
>;

export const MISSING_EU_VAT_ID_MESSAGE =
  "Add the brand's EU VAT ID in its billing settings before invoicing. Reverse charge needs it.";

const REVERSE_CHARGE_STATEMENT =
  "Reverse charge / BTW verlegd: VAT to be accounted for by the recipient.";

const EU_VAT_ID_PATTERN = /^[A-Z]{2}[A-Z0-9]{2,12}$/;

function normalizeVatId(taxId: string | null | undefined): string {
  return (taxId ?? "").replace(/[\s.-]/g, "").toUpperCase();
}

export function deriveBrandVatTreatment({
  billingAddress,
}: {
  billingAddress?: { country: string } | null;
}): BrandVatTreatment {
  const country = billingAddress?.country.trim().toUpperCase();
  if (country === "NL") return "nl_vat";
  return isEuTaxCountry(country) ? "reverse_charge" : "none";
}

export function hasValidEuVatId(taxId: string | null | undefined): boolean {
  return EU_VAT_ID_PATTERN.test(normalizeVatId(taxId));
}

export function brandReverseChargeFooter(
  taxId: string | null | undefined,
): string {
  const vatId = normalizeVatId(taxId);
  return vatId
    ? `${REVERSE_CHARGE_STATEMENT} Customer VAT ID: ${vatId}`
    : REVERSE_CHARGE_STATEMENT;
}
