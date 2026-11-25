import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";

export function formatBrandPaymentTerms(days: number | null): string {
  const effective = days ?? DEFAULT_PAYMENT_TERMS_DAYS;
  if (effective === 0) return "Due on receipt";
  if (effective === 1) return "1 day after the invoice date";
  return `${effective} days after the invoice date`;
}
