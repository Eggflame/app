import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { asCents, type Cents, sumCents } from "@/lib/money";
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
  amountCents: Cents;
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

const ONE_DAY_SECONDS = 24 * 60 * 60;

/**
 * Finds a Transfer a past attempt created for the payout. Stripe forgets an
 * idempotency key after 24 hours, so a retry past that point cannot rely on it.
 * Looks one day before `attemptedAt` to cover clock skew. A fully reversed
 * Transfer does not count.
 */
export async function findTransferForPayout(
  {
    destination,
    payoutId,
    attemptedAt,
  }: { destination: string; payoutId: string; attemptedAt: Date },
  client: Stripe = stripe,
): Promise<Stripe.Transfer | null> {
  const transfers = client.transfers.list({
    destination,
    created: {
      gte: Math.floor(attemptedAt.getTime() / 1000) - ONE_DAY_SECONDS,
    },
    limit: 100,
    expand: ["data.destination_payment"],
  });
  for await (const transfer of transfers) {
    if (transfer.metadata.payout_id === payoutId && !transfer.reversed) {
      return transfer;
    }
  }
  return null;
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
  // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: sets absolute metadata values, so a repeat converges, see #1065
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
  // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: sets absolute metadata values, so a repeat converges, see #1065
  await stripe.transfers.update(transferId, {
    metadata: { campaign_id: campaignId, payout_id: payoutId },
  });
}

/** Platform available balance for one currency, in cents (0 on failure). */
export async function getStripeAvailableBalance(
  currency: string,
): Promise<Cents> {
  try {
    const balance = await stripe.balance.retrieve();
    const entry = balance.available.find(
      (b) => b.currency === currency.toLowerCase(),
    );
    return asCents(entry?.amount) ?? sumCents();
  } catch (error) {
    logger.warn({ error, currency }, "Failed to read Stripe balance");
    return sumCents();
  }
}

export type StripeBalanceSummary = {
  /** Available cents per currency (uppercase ISO 4217 code). */
  available: Record<string, Cents>;
  /** Pending (not yet settled) cents per currency. */
  pending: Record<string, Cents>;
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
  amounts: Pick<Stripe.Balance.Available, "amount" | "currency">[],
): Record<string, Cents> {
  const record: Record<string, Cents> = {};
  for (const entry of amounts) {
    const currency = entry.currency.toUpperCase();
    record[currency] = sumCents(
      record[currency] ?? sumCents(),
      asCents(entry.amount),
    );
  }
  return record;
}

export async function getStripeTransferWithDestinationPayment(
  transferId: string,
): Promise<Stripe.Transfer> {
  return await stripe.transfers.retrieve(transferId, {
    expand: ["destination_payment"],
  });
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
    stripeTransferAmount: asCents(transfer.amount),
    stripeTransferCurrency: transfer.currency,
    stripeTransferCreatedAt: new Date(transfer.created * 1000),
  };
}
