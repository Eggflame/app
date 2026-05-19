/**
 * Pure transfer-math helpers for the multi-currency payout-release flow.
 *
 * Per PRD #87 / issue #97:
 *  - Each Payout carries `currency` snapshotted from `Campaign.currency`.
 *  - At release time we apply a Stripe FX Quote (brand-ccy → EUR) to convert
 *    the line-item amount to the EUR amount used in the Stripe Transfer.
 *  - `Math.round` per line item; cumulative rounding is intentional and
 *    feeds the realised-margin / FX-correction line at campaign settlement.
 *  - The realised EUR margin per campaign equals
 *      `inboundEurFromBrand − sum(creatorTransfersEur)`.
 *
 * These helpers are stateless and side-effect-free so the unit-test harness
 * (#88) can exercise EUR pass-through, rounding, and multi-line-item
 * summation without touching Stripe.
 */

export const EUR = "EUR" as const;

/** Convert a brand-currency amount (cents) to EUR cents using the given rate. */
export function brandCentsToEurCents(
  amountCents: number,
  brandCurrency: string,
  brandToEurRate: number,
): number {
  if (!Number.isFinite(amountCents)) {
    throw new Error(`Invalid amountCents: ${amountCents}`);
  }
  if (brandCurrency.toUpperCase() === EUR) {
    // Pass-through: the campaign is already EUR-denominated, no FX needed.
    return Math.round(amountCents);
  }
  if (!Number.isFinite(brandToEurRate) || brandToEurRate <= 0) {
    throw new Error(
      `Invalid brand→EUR rate for ${brandCurrency}: ${brandToEurRate}`,
    );
  }
  return Math.round(amountCents * brandToEurRate);
}

/** Convert an EUR-cents amount to creator-currency cents using the given rate. */
export function eurCentsToCreatorCents(
  eurCents: number,
  creatorCurrency: string,
  eurToCreatorRate: number,
): number {
  if (!Number.isFinite(eurCents)) {
    throw new Error(`Invalid eurCents: ${eurCents}`);
  }
  if (creatorCurrency.toUpperCase() === EUR) {
    return Math.round(eurCents);
  }
  if (!Number.isFinite(eurToCreatorRate) || eurToCreatorRate <= 0) {
    throw new Error(
      `Invalid EUR→creator rate for ${creatorCurrency}: ${eurToCreatorRate}`,
    );
  }
  return Math.round(eurCents * eurToCreatorRate);
}

/**
 * Sum the per-line-item EUR amounts using the same rate. `Math.round` is
 * applied per line item — that's the rounding behaviour the PRD specifies,
 * and the cumulative drift contributes to the realised-margin line.
 */
export function sumLineItemsToEurCents(
  lineItems: { amount: number }[],
  brandCurrency: string,
  brandToEurRate: number,
): number {
  return lineItems.reduce(
    (sum, li) =>
      sum + brandCentsToEurCents(li.amount, brandCurrency, brandToEurRate),
    0,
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

/**
 * Realised EUR margin for a campaign — see PRD user story #22.
 *
 *   margin = inboundEurFromBrand − sum(creatorTransfersEur)
 *
 * Positive = Eggflame kept funds. Negative = Eggflame ate FX.
 */
export function realisedEurMargin({
  inboundEurFromBrand,
  creatorTransfersEur,
}: {
  inboundEurFromBrand: number;
  creatorTransfersEur: number[];
}): number {
  const out = creatorTransfersEur.reduce((s, n) => s + n, 0);
  return inboundEurFromBrand - out;
}
