import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

/**
 * Creates a Stripe Transfer denominated in EUR to a connected account.
 *
 * Per PRD #87 / issue #97, the EUR amount is pre-computed by the caller
 * via a Stripe FX Quote (`brandCurrency → EUR`); a second FX Quote
 * (`EUR → creatorCurrency`) is locked and its id passed in so the
 * creator's landing amount is predictable. `source_transaction` is set
 * **only** when the originating brand-side invoice's charge is a card
 * payment; ACH/SEPA settle later via webhook so we omit it for those
 * payment methods. The idempotency key is derived from the payout id.
 */
export async function createStripeTransfer({
  eurAmountCents,
  stripeAccountId,
  campaignId,
  payoutId,
  sourceTransactionId,
  fxQuoteId,
  idempotencyKey,
}: {
  /** EUR cents, computed from the line item via the brand→EUR FX quote. */
  eurAmountCents: number;
  /** Connected account id (`acct_...`) of the destination creator. */
  stripeAccountId: string;
  campaignId: string;
  payoutId: string;
  /** Stripe charge id from the brand-side invoice. Only set for card payments. */
  sourceTransactionId?: string | null;
  /** EUR → creator-currency FX Quote id (omitted for synthetic 1:1 quotes). */
  fxQuoteId?: string | null;
  idempotencyKey: string;
}) {
  const params: Stripe.TransferCreateParams = {
    amount: eurAmountCents,
    currency: "eur",
    destination: stripeAccountId,
    metadata: {
      campaignId,
      payoutId,
    },
  };
  if (sourceTransactionId) {
    params.source_transaction = sourceTransactionId;
  }
  if (fxQuoteId) {
    // The Stripe SDK we pin doesn't yet type `fx_quote` on TransferCreateParams.
    (params as unknown as { fx_quote: string }).fx_quote = fxQuoteId;
  }

  return await stripe.transfers.create(params, { idempotencyKey });
}

export async function getStripeTransfer(stripeTransferId: string) {
  try {
    return await stripe.transfers.retrieve(stripeTransferId);
  } catch (error) {
    logger.error(
      { error, stripeTransferId },
      "Failed to retrieve Stripe transfer",
    );
    throw new Error("Failed to retrieve transfer from Stripe");
  }
}

/** Extract denormalized fields from a Stripe transfer object */
export function extractStripeTransferFields(transfer: Stripe.Transfer) {
  return {
    stripeTransferAmount: transfer.amount,
    stripeTransferCurrency: transfer.currency,
    stripeTransferCreatedAt: new Date(transfer.created * 1000),
  };
}

/**
 * Inspect a Stripe Charge to decide whether the originating brand-side
 * invoice was paid by card (in which case we must pass `source_transaction`
 * on the Transfer) or by an async-settled rail like ACH/SEPA (in which
 * case we omit `source_transaction` and rely on the webhook to surface
 * settlement later).
 */
export function isCardPayment(charge: Stripe.Charge | null | undefined): boolean {
  if (!charge) return false;
  const type = charge.payment_method_details?.type;
  return type === "card" || type === "card_present";
}

/**
 * Resolve the brand-side charge for a given Stripe invoice. Returns
 * null if the invoice has no charge yet (e.g. ACH/SEPA still pending).
 */
export async function getInvoiceCharge(
  stripeInvoiceId: string,
): Promise<Stripe.Charge | null> {
  const invoice = await stripe.invoices.retrieve(stripeInvoiceId, {
    expand: ["charge.payment_method_details"],
  });
  const charge = (invoice as unknown as { charge?: Stripe.Charge | string | null })
    .charge;
  if (!charge) return null;
  if (typeof charge === "string") {
    return await stripe.charges.retrieve(charge);
  }
  return charge;
}
