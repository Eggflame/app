import { asCents, type Cents, sumCents } from "@/lib/money";

/** Stripe timestamps are Unix seconds; convert to a Date, or null when absent. */
export function stripeEpochToDate(
  seconds: number | null | undefined,
): Date | null {
  return typeof seconds === "number" ? new Date(seconds * 1000) : null;
}

export function stripeInvoiceTaxCents(invoice: {
  total_taxes?: { amount: number }[] | null;
}): Cents {
  return sumCents(
    ...(invoice.total_taxes ?? []).map((tax) => asCents(tax.amount)),
  );
}
