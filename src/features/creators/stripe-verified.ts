export type DeriveStripeVerifiedInput = {
  isMerchantActive: boolean;
  isRecipientActive: boolean;
  currentlyDue: readonly (string | null | undefined)[] | null | undefined;
};

/**
 * Returns true only when BOTH connected-account capabilities are
 * actually `active` (merchant.card_payments and
 * recipient.stripe_balance.stripe_transfers) AND Stripe has no
 * outstanding user-action requirements.
 *
 * This is the single source of truth for "verified" — used by the
 * account.updated webhook to flip `Creator.stripeVerified`, by the
 * admin UI to hide the onboarding-link button, and by downstream
 * payout / invoicing gates.
 *
 * NOTE: a configuration being attached (`applied_configurations`
 * containing "merchant" / "recipient") is NOT enough — the underlying
 * capability stays `pending` until verification clears. Caller must
 * pass the `*Active` flags derived from capability `status === "active"`.
 */
export function deriveStripeVerified(
  input: DeriveStripeVerifiedInput,
): boolean {
  if (!input.isMerchantActive || !input.isRecipientActive) return false;

  const due = input.currentlyDue ?? [];
  const hasPendingUserAction = due.some((d) => d != null && d !== "");
  return !hasPendingUserAction;
}
