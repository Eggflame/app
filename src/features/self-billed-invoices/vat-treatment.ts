import { isEuCountry } from "@/config/eu-countries";
import type { Prisma } from "@/generated/prisma/client";

export type VatTreatment =
  | "nl_vat"
  | "nl_vat_inclusive"
  | "reverse_charge"
  | "none";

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
  const isEuVatRegisteredBusiness =
    (taxIdTypes ?? []).some((type) => type.endsWith("_vat")) &&
    isEuCountry(taxCountry);

  if (!isEuVatRegisteredBusiness) {
    return "none";
  }

  return taxCountry === "NL" ? "nl_vat" : "reverse_charge";
}
