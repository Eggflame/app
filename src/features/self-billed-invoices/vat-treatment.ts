import { isEuCountry } from "@/config/eu-countries";

export type VatTreatment = "nl_vat" | "reverse_charge" | "none";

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
