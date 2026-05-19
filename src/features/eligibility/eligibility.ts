/**
 * Shared eligibility rules — one source of truth for "which entity is
 * eligible for which operation". Every UI surface that gates a picker
 * or a button reaches through these pure functions instead of inlining
 * the rule. Webhooks/server actions enforce the same invariants
 * server-side; these modules exist so the UI never *offers* something
 * the server would then reject.
 *
 * All functions here are pure and synchronous. The denormalized
 * `Creator.stripeVerified` column is the cached projection of
 * `deriveStripeVerified(getStripeAccountStatus(...))`, kept current by
 * the Connect account webhook — so verification can be answered
 * without a live Stripe round-trip in any list-rendering path.
 */

export function verifiedCreatorsOnly<T extends { stripeVerified: boolean }>(
  creators: T[],
): T[] {
  return creators.filter((c) => c.stripeVerified);
}

const INVOICEABLE_CAMPAIGN_STATUSES = new Set(["active", "completed"]);

export function invoiceableCampaigns<T extends { status: string }>(
  campaigns: T[],
): T[] {
  return campaigns.filter((c) => INVOICEABLE_CAMPAIGN_STATUSES.has(c.status));
}

export type ReleasablePayoutGateInput = {
  payout: { stripeTransferId: string | null };
  invoice: { stripeInvoiceStatus: string | null } | null;
  campaign: { status: string };
  lineItem: { amount: number } | null;
};

export type EligibilityVerdict =
  | { allowed: true }
  | { allowed: false; reason: string };

/**
 * Mirrors the server-side gates in `releasePayoutCore` so the Release
 * button reflects exactly what would happen if pressed. Order matches
 * the server: already-released → campaign status → invoice paid →
 * positive amount. The first failing gate wins so the tooltip surfaces
 * the most actionable next step.
 *
 * Verified-creator and self-billing-eligibility gates also exist
 * server-side but require live Stripe state — the UI doesn't pre-check
 * them; instead the server-side error becomes the toast message via
 * the action error boundary.
 */
export function releasablePayoutGate(
  input: ReleasablePayoutGateInput,
): EligibilityVerdict {
  if (input.payout.stripeTransferId) {
    return { allowed: false, reason: "Payout already released" };
  }
  if (input.campaign.status !== "completed") {
    return {
      allowed: false,
      reason: "Mark the campaign as completed before releasing payouts",
    };
  }
  const invoicePaid = input.invoice?.stripeInvoiceStatus === "paid";
  if (!invoicePaid) {
    return { allowed: false, reason: "Invoice must be paid first" };
  }
  const amount = input.lineItem?.amount ?? 0;
  if (amount <= 0) {
    return { allowed: false, reason: "Payout amount must be greater than 0" };
  }
  return { allowed: true };
}

/**
 * A creator must have at least one channel — enforced by spec and by
 * the create-creator action. The settings editor uses this to disable
 * the trash button on the final row instead of silently letting the
 * admin remove it client-side and then surprise them with a save-time
 * error.
 */
export function canDeleteChannel(channelCount: number): EligibilityVerdict {
  if (channelCount <= 1) {
    return {
      allowed: false,
      reason: "A creator must have at least one channel",
    };
  }
  return { allowed: true };
}
