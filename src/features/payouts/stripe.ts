import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

/**
 * Creates a Stripe Transfer denominated in EUR to a connected account.
 *
 * Eggflame holds EUR on the platform account. The EUR amount is the brand
 * invoice's actual EUR settlement (read from the BalanceTransaction) split
 * proportionally across the campaign's line items. Stripe converts EUR →
 * the creator's connected-account currency at Transfer time; the resulting
 * `destination_payment` is expanded so the caller can read back the
 * landed amount without a second API hop.
 *
 * `source_transaction` is set **only** when the originating brand-side
 * invoice's charge is a card payment; ACH/SEPA settle later via webhook so
 * we omit it for those payment methods. The idempotency key is derived
 * from the payout id.
 */
export async function createStripeTransfer({
  eurAmountCents,
  stripeAccountId,
  campaignId,
  payoutId,
  sourceTransactionId,
  idempotencyKey,
}: {
  /** EUR cents to transfer to the creator's connected account. */
  eurAmountCents: number;
  /** Connected account id (`acct_...`) of the destination creator. */
  stripeAccountId: string;
  campaignId: string;
  payoutId: string;
  /** Stripe charge id from the brand-side invoice. Only set for card payments. */
  sourceTransactionId?: string | null;
  idempotencyKey: string;
}): Promise<Stripe.Transfer> {
  const params: Stripe.TransferCreateParams = {
    amount: eurAmountCents,
    currency: "eur",
    destination: stripeAccountId,
    expand: ["destination_payment"],
    metadata: {
      campaignId,
      payoutId,
    },
  };
  if (sourceTransactionId) {
    params.source_transaction = sourceTransactionId;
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
export function isCardPayment(
  charge: Stripe.Charge | null | undefined,
): boolean {
  if (!charge) return false;
  const type = charge.payment_method_details?.type;
  return type === "card" || type === "card_present";
}

/**
 * Resolve the brand-side charge for a given Stripe invoice. Returns
 * null if the invoice has no charge yet (e.g. ACH/SEPA still pending).
 * Expands `balance_transaction` so callers can read the EUR-settled
 * amount and the Stripe-applied exchange rate without a second hop.
 */
export async function getInvoiceCharge(
  stripeInvoiceId: string,
): Promise<Stripe.Charge | null> {
  const invoice = await stripe.invoices.retrieve(stripeInvoiceId, {
    expand: ["charge.payment_method_details", "charge.balance_transaction"],
  });
  const charge = (
    invoice as unknown as { charge?: Stripe.Charge | string | null }
  ).charge;
  if (!charge) return null;
  if (typeof charge === "string") {
    return await stripe.charges.retrieve(charge, {
      expand: ["balance_transaction", "payment_method_details"],
    });
  }
  return charge;
}

/**
 * Brand-invoice EUR settlement. Reads the EUR-cents credited to the
 * platform account and the Stripe-applied exchange rate from the charge's
 * BalanceTransaction. Returns `null` if the BalanceTransaction is not yet
 * available (e.g. ACH/SEPA still settling) — callers should defer.
 *
 * For EUR brands this still works (rate == 1), but callers typically skip
 * the lookup entirely when the brand currency is already EUR.
 */
export async function getBrandInvoiceEurSettlement(
  stripeInvoiceId: string,
): Promise<{ eurReceivedCents: number; exchangeRate: number } | null> {
  const charge = await getInvoiceCharge(stripeInvoiceId);
  if (!charge) return null;
  const bt = (
    charge as unknown as {
      balance_transaction?: Stripe.BalanceTransaction | string | null;
    }
  ).balance_transaction;
  let balanceTransaction: Stripe.BalanceTransaction | null = null;
  if (typeof bt === "string") {
    balanceTransaction = await stripe.balanceTransactions.retrieve(bt);
  } else if (bt) {
    balanceTransaction = bt;
  }
  if (!balanceTransaction) return null;
  if (balanceTransaction.currency !== "eur") {
    throw new Error(
      `Brand invoice BalanceTransaction settled in ${balanceTransaction.currency}, expected EUR`,
    );
  }
  return {
    eurReceivedCents: balanceTransaction.amount,
    exchangeRate: balanceTransaction.exchange_rate ?? 1,
  };
}
