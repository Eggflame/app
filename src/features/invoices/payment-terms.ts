import { addDays } from "date-fns";
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";

export function dueDateForBrand(
  brand: { paymentTerms: number | null } | null | undefined,
) {
  return addDays(new Date(), brand?.paymentTerms ?? DEFAULT_PAYMENT_TERMS_DAYS);
}
