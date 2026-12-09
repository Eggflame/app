import { type Cents, splitCents } from "@/lib/money";

/**
 * The received settlement amount of a converted-currency invoice includes the
 * brand's VAT. Creators share only the net part, so scale it by
 * `total_excluding_tax / total`. Rounds down so shares never exceed the net.
 */
export function netReceivedCents({
  receivedCents,
  invoiceTotalCents,
  invoiceTotalExcludingTaxCents,
}: {
  receivedCents: Cents;
  invoiceTotalCents: Cents;
  invoiceTotalExcludingTaxCents: Cents;
}): Cents {
  if (
    !Number.isSafeInteger(receivedCents) ||
    !Number.isSafeInteger(invoiceTotalCents) ||
    !Number.isSafeInteger(invoiceTotalExcludingTaxCents)
  ) {
    throw new Error("netReceivedCents: amounts must be integer cents");
  }
  if (invoiceTotalCents <= 0) {
    throw new Error(
      `netReceivedCents: invoiceTotalCents must be > 0, got ${invoiceTotalCents}`,
    );
  }
  if (
    receivedCents < 0 ||
    invoiceTotalExcludingTaxCents < 0 ||
    invoiceTotalExcludingTaxCents > invoiceTotalCents
  ) {
    throw new Error("netReceivedCents: invalid amount");
  }
  return splitCents(
    receivedCents,
    invoiceTotalExcludingTaxCents,
    invoiceTotalCents,
  );
}

/**
 * Per-line-item amount = floor(received * lineItemBrandAmount / brandInvoiceTotal).
 * Each payout is released on its own, so rounding down is what keeps the parts
 * from adding up to more than was received; the leftover cents stay on the
 * platform balance.
 */
export function proportionalSplit({
  receivedCents,
  brandInvoiceTotalCents,
  lineItemBrandAmountCents,
}: {
  receivedCents: number;
  brandInvoiceTotalCents: number;
  lineItemBrandAmountCents: number;
}): number {
  if (
    !Number.isSafeInteger(receivedCents) ||
    !Number.isSafeInteger(brandInvoiceTotalCents) ||
    !Number.isSafeInteger(lineItemBrandAmountCents)
  ) {
    throw new Error("proportionalSplit: amounts must be integer cents");
  }
  if (brandInvoiceTotalCents <= 0) {
    throw new Error(
      `proportionalSplit: brandInvoiceTotalCents must be > 0, got ${brandInvoiceTotalCents}`,
    );
  }
  if (lineItemBrandAmountCents < 0 || receivedCents < 0) {
    throw new Error("proportionalSplit: negative amount");
  }
  return Number(
    (BigInt(receivedCents) * BigInt(lineItemBrandAmountCents)) /
      BigInt(brandInvoiceTotalCents),
  );
}
