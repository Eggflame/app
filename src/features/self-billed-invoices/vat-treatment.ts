import { isEuCountry } from "@/config/eu-countries";
import type { Prisma } from "@/generated/prisma/client";

export const VAT_TREATMENTS = [
  "nl_vat",
  "nl_vat_inclusive",
  "reverse_charge",
  "none",
] as const;

export type VatTreatment = (typeof VAT_TREATMENTS)[number];

export function isVatTreatment(value: string): value is VatTreatment {
  return (VAT_TREATMENTS as readonly string[]).includes(value);
}

export const creatorVatSelect = {
  taxIdTypes: true,
  taxCountry: true,
} as const satisfies Prisma.CreatorSelect;

export function deriveVatTreatment({
  taxIdTypes,
  taxCountry,
}: {
  taxIdTypes?: string[];
  taxCountry?: string | null;
}): VatTreatment {
  const country = taxCountry?.trim().toUpperCase();
  const isEuVatRegisteredBusiness =
    (taxIdTypes ?? []).some((type) => type.endsWith("_vat")) &&
    isEuCountry(country);

  if (!isEuVatRegisteredBusiness) {
    return "none";
  }

  return country === "NL" ? "nl_vat" : "reverse_charge";
}
