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

export function extractStripeTransferFields(transfer: Stripe.Transfer) {
  return {
    stripeTransferAmount: transfer.amount,
    stripeTransferCurrency: transfer.currency,
    stripeTransferCreatedAt: new Date(transfer.created * 1000),
  };
}
