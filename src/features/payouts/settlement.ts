import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";

/**
 * Reads what Stripe actually credited to the creator's connected account
 * after the EUR Transfer landed. This is the one place that knows the
 * post-conversion Stripe shape — keeping it isolated means the release
 * flow has a single, well-tested seam for "what did the creator receive?"
 *
 * The Transfer must have been created with `expand: ['destination_payment']`.
 * The connected-account BalanceTransaction is retrieved with `stripeAccount`
 * because it lives on the destination account, not the platform.
 */
export async function readCreatorSettlement({
  transfer,
  stripeAccountId,
}: {
  transfer: Stripe.Transfer;
  stripeAccountId: string;
}): Promise<{
  creatorAmountCents: number;
  creatorCurrency: string;
  exchangeRate: number;
}> {
  const dest = transfer.destination_payment;
  if (!dest || typeof dest === "string") {
    throw new Error(
      `Transfer ${transfer.id} is missing an expanded destination_payment`,
    );
  }
  // The destination payment lives on the connected account. Its amount
  // and currency reflect what landed on the creator side post-FX.
  const creatorCurrency = dest.currency;
  const creatorAmountCents = dest.amount;

  // The exchange rate is on the connected-account BalanceTransaction
  // associated with the destination payment. It is `null` when no
  // conversion happened (EUR-account creators).
  const btRef = (
    dest as unknown as {
      balance_transaction?: Stripe.BalanceTransaction | string | null;
    }
  ).balance_transaction;
  let exchangeRate = 1;
  if (typeof btRef === "string") {
    const bt = await stripe.balanceTransactions.retrieve(btRef, undefined, {
      stripeAccount: stripeAccountId,
    });
    exchangeRate = bt.exchange_rate ?? 1;
  } else if (btRef) {
    exchangeRate = btRef.exchange_rate ?? 1;
  }

  return {
    creatorAmountCents,
    creatorCurrency,
    exchangeRate,
  };
}
