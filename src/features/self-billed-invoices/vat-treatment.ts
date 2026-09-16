import type Stripe from "stripe";
import { isEuCountry } from "@/config/eu-countries";
import type { Prisma } from "@/generated/prisma/client";

export type VatTreatment = "nl_vat" | "reverse_charge" | "none";

export const creatorVatSelect = {
  taxIdTypes: true,
  taxCountry: true,
} as const satisfies Prisma.CreatorSelect;

type AccountIdentity = NonNullable<Stripe.V2.Core.Account["identity"]>;
type BusinessIdNumberType = NonNullable<
  AccountIdentity["business_details"]
>["id_numbers"] extends Array<{ type: infer T }> | undefined
  ? T
  : never;
type IndividualIdNumberType = NonNullable<
  AccountIdentity["individual"]
>["id_numbers"] extends Array<{ type: infer T }> | undefined
  ? T
  : never;

export type VatIdNumberType = Extract<
  BusinessIdNumberType | IndividualIdNumberType,
  `${string}_vat`
>;

function isVatIdNumberType(type: string): type is VatIdNumberType {
  return type.endsWith("_vat");
}

export function deriveVatTreatment({
  taxIdTypes,
  taxCountry,
}: {
  taxIdTypes?: string[] | null;
  taxCountry?: string | null;
}): VatTreatment {
  const isEuVatRegisteredBusiness =
    (taxIdTypes ?? []).some(isVatIdNumberType) && isEuCountry(taxCountry);

  if (!isEuVatRegisteredBusiness) {
    return "none";
  }

  return taxCountry === "NL" ? "nl_vat" : "reverse_charge";
}
