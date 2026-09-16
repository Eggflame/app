import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

export async function createStripeTransfer({
  amountCents,
  currency,
  stripeAccountId,
  campaignId,
  payoutId,
  sourceTransactionId,
  idempotencyKey,
}: {
  amountCents: number;
  /** ISO 4217. Must match a currency Stripe holds on the platform balance. */
  currency: string;
  stripeAccountId: string;
  campaignId: string;
  payoutId: string;
  /** Only set for card payments. */
  sourceTransactionId?: string | null;
  idempotencyKey: string;
}): Promise<Stripe.Transfer> {
  const params: Stripe.TransferCreateParams = {
    amount: amountCents,
    currency: currency.toLowerCase(),
    destination: stripeAccountId,
    expand: ["destination_payment"],
    metadata: {
      campaign_id: campaignId,
      payout_id: payoutId,
    },
  };
  if (sourceTransactionId) {
    params.source_transaction = sourceTransactionId;
  }

  return await stripe.transfers.create(params, { idempotencyKey });
}

/**
 * Tag the platform-side Transfer with the self-billed invoice it corresponds to,
 * so accounting can reconcile each Transfer to the creator-side invoice.
 * Stripe merges metadata by key, so existing keys (campaign_id, payout_id) are preserved.
 */
export async function tagTransferWithSelfBilledInvoice({
  transferId,
  stripeInvoiceId,
  stripeAccountId,
}: {
  transferId: string;
  stripeInvoiceId: string;
  stripeAccountId: string;
}): Promise<void> {
  await stripe.transfers.update(transferId, {
    metadata: {
      self_billed_invoice_id: stripeInvoiceId,
      self_billed_invoice_account: stripeAccountId,
    },
  });
}

export async function tagTransferWithPayout({
  transferId,
  campaignId,
  payoutId,
}: {
  transferId: string;
  campaignId: string;
  payoutId: string;
}): Promise<void> {
  await stripe.transfers.update(transferId, {
    metadata: { campaign_id: campaignId, payout_id: payoutId },
  });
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

/** Platform available balance for one currency, in cents (0 on failure). */
export async function getStripeAvailableBalance(
  currency: string,
): Promise<number> {
  try {
    const balance = await stripe.balance.retrieve();
    const entry = balance.available.find(
      (b) => b.currency === currency.toLowerCase(),
    );
    return entry?.amount ?? 0;
  } catch (error) {
    logger.warn({ error, currency }, "Failed to read Stripe balance");
    return 0;
  }
}

export type StripeBalanceSummary = {
  /** Available cents per currency (uppercase ISO 4217 code). */
  available: Record<string, number>;
  /** Pending (not yet settled) cents per currency. */
  pending: Record<string, number>;
};

/** The whole platform balance, every currency Stripe holds, in one call. Null on failure. */
export async function getStripeBalanceSummary(): Promise<StripeBalanceSummary | null> {
  try {
    const balance = await stripe.balance.retrieve();
    return {
      available: toCurrencyRecord(balance.available),
      pending: toCurrencyRecord(balance.pending),
    };
  } catch (error) {
    logger.warn({ error }, "Failed to read Stripe balance");
    return null;
  }
}

function toCurrencyRecord(
  amounts: { amount: number; currency: string }[],
): Record<string, number> {
  const record: Record<string, number> = {};
  for (const entry of amounts) {
    const currency = entry.currency.toUpperCase();
    record[currency] = (record[currency] ?? 0) + entry.amount;
  }
  return record;
}

export async function getStripeBalanceTransaction(
  balanceTransactionId: string,
  options?: { stripeAccountId?: string },
): Promise<Stripe.BalanceTransaction> {
  return await stripe.balanceTransactions.retrieve(
    balanceTransactionId,
    undefined,
    options?.stripeAccountId
      ? { stripeAccount: options.stripeAccountId }
      : undefined,
  );
}

/** Retrieve an invoice with its payments expanded down to the PaymentIntent. */
export async function getStripeInvoiceWithPayments(
  stripeInvoiceId: string,
): Promise<Stripe.Invoice> {
  return await stripe.invoices.retrieve(stripeInvoiceId, {
    expand: ["payments.data.payment.payment_intent"],
  });
}

/** Retrieve a charge with its balance transaction and payment method details expanded. */
export async function getStripeChargeWithBalanceTransaction(
  chargeId: string,
): Promise<Stripe.Charge> {
  return await stripe.charges.retrieve(chargeId, {
    expand: ["balance_transaction", "payment_method_details"],
  });
}

export function extractStripeTransferFields(transfer: Stripe.Transfer) {
  return {
    stripeTransferAmount: transfer.amount,
    stripeTransferCurrency: transfer.currency,
    stripeTransferCreatedAt: new Date(transfer.created * 1000),
  };
}
