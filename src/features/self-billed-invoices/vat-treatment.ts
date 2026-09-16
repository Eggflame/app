import { isEuCountry } from "@/config/eu-countries";
import type { Prisma } from "@/generated/prisma/client";

export type VatTreatment = "nl_vat" | "reverse_charge" | "none";

/**
 * Shared Prisma select for the Creator fields `deriveVatTreatment` needs, so
 * every query that derives a treatment stays in lockstep with its inputs.
 */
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
