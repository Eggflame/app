/**
 * Pure eligibility check for issuing a self-billed invoice.
 *
 * The issuance primitive (#96) needs:
 *   - the creator to have agreed to self-billing
 *   - the creator to have a Stripe Connect account
 *   - the creator to have a tax country (so the footer text can pick the
 *     right VAT statement)
 *
 * Anything else (campaign currency, line-item amount, payout state) is
 * checked at the call site. Returning a structured reason lets the UI
 * surface "what does this creator need?" without re-implementing the
 * check.
 */

export type SelfBilledEligibility =
  | { eligible: true }
  | { eligible: false; reason: string };

export type EligibilityCreator = {
  stripeAccountId?: string | null;
  selfBillingAgreedAt?: Date | null;
  taxCountry?: string | null;
};

export function isCreatorEligibleForSelfBilling(
  creator: EligibilityCreator,
): SelfBilledEligibility {
  if (!creator.stripeAccountId) {
    return {
      eligible: false,
      reason: "Creator has no Stripe Connect account",
    };
  }
  if (!creator.selfBillingAgreedAt) {
    return {
      eligible: false,
      reason: "Creator has not agreed to self-billing",
    };
  }
  if (!creator.taxCountry) {
    return {
      eligible: false,
      reason: "Creator has not provided a tax country",
    };
  }
  return { eligible: true };
}
