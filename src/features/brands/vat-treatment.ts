import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";

export type BrandVatTreatment = Extract<VatTreatment, "nl_vat" | "none">;

export function deriveBrandVatTreatment({
  billingAddress,
}: {
  billingAddress?: {
    line1: string;
    line2?: string | null;
    city: string;
    state?: string | null;
    postalCode: string;
    country: string;
  } | null;
}): BrandVatTreatment {
  return billingAddress?.country.toUpperCase() === "NL" ? "nl_vat" : "none";
}
