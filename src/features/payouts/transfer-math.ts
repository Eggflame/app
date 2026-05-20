/**
 * Pure transfer-math helpers for the multi-currency payout-release flow.
 *
 * The release flow holds EUR on the platform account. Brand invoices in
 * non-EUR currencies are auto-converted by Stripe at charge time; we read
 * back the actual EUR credited from the brand-invoice's BalanceTransaction
 * and split that proportionally across the campaign's line items. The
 * EUR → creator-currency leg is handled by Stripe at Transfer time and is
 * read back from the expanded `destination_payment` (see `settlement.ts`).
 */

/**
 * Per-line-item EUR cents = round(eurReceived × lineItemBrandAmount / brandInvoiceTotal).
 *
 * For EUR brands the caller passes `eurReceived === brandInvoiceTotal`, which
 * collapses to identity. For non-EUR brands the rounding drift across line
 * items is absorbed by the realised EUR margin retained on the platform —
 * the brand-side invoice total in EUR is the cap; per-line splits sum to
 * at most that.
 */
export function proportionalEurSplit({
  eurReceivedCents,
  brandInvoiceTotalCents,
  lineItemBrandAmountCents,
}: {
  eurReceivedCents: number;
  brandInvoiceTotalCents: number;
  lineItemBrandAmountCents: number;
}): number {
  if (
    !Number.isFinite(eurReceivedCents) ||
    !Number.isFinite(brandInvoiceTotalCents) ||
    !Number.isFinite(lineItemBrandAmountCents)
  ) {
    throw new Error("proportionalEurSplit: non-finite input");
  }
  if (brandInvoiceTotalCents <= 0) {
    throw new Error(
      `proportionalEurSplit: brandInvoiceTotalCents must be > 0, got ${brandInvoiceTotalCents}`,
    );
  }
  if (lineItemBrandAmountCents < 0 || eurReceivedCents < 0) {
    throw new Error("proportionalEurSplit: negative amount");
  }
  return Math.round(
    (eurReceivedCents * lineItemBrandAmountCents) / brandInvoiceTotalCents,
  );
}

/**
 * Distributes a campaign's `platformFeeAmount` across its payouts in
 * proportion to each payout's line-item amount. Used by the admin
 * Payouts list to render per-row "Platform fee" and "Creator amount"
 * columns without re-deriving the rule in the UI layer.
 *
 * Rounding: per-payout rounds to whole cents; the last payout absorbs
 * the rounding residual so `sum(shares) === campaignPlatformFeeAmount`
 * exactly. This matches the property the brand-side invoice already
 * guarantees and keeps the per-payout breakdown reconcilable against
 * the single platform-fee line on the brand invoice.
 */
export function distributePlatformFeeAcrossPayouts({
  payoutLineItemAmounts,
  campaignPlatformFeeAmount,
}: {
  payoutLineItemAmounts: number[];
  campaignPlatformFeeAmount: number;
}): number[] {
  if (campaignPlatformFeeAmount <= 0 || payoutLineItemAmounts.length === 0) {
    return payoutLineItemAmounts.map(() => 0);
  }
  const total = payoutLineItemAmounts.reduce((s, n) => s + n, 0);
  if (total <= 0) {
    return payoutLineItemAmounts.map(() => 0);
  }
  const shares = payoutLineItemAmounts.map((amount) =>
    Math.round((amount / total) * campaignPlatformFeeAmount),
  );
  const drift = campaignPlatformFeeAmount - shares.reduce((s, n) => s + n, 0);
  if (drift !== 0 && shares.length > 0) {
    shares[shares.length - 1] += drift;
  }
  return shares;
}
