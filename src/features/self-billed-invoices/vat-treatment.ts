import { isEuCountry } from "@/config/eu-countries";
import type { Prisma } from "@/generated/prisma/client";

export type VatTreatment = "nl_vat" | "reverse_charge" | "none";

export const creatorVatSelect = {
  taxId: true,
  taxCountry: true,
} as const satisfies Prisma.CreatorSelect;

export function deriveVatTreatment({
  taxId,
  taxCountry,
}: {
  taxId?: string | null;
  taxCountry?: string | null;
}): VatTreatment {
  const isEuVatRegisteredBusiness = Boolean(taxId) && isEuCountry(taxCountry);
  return isEuVatRegisteredBusiness ? "reverse_charge" : "none";
}
