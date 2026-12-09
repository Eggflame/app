import type Stripe from "stripe";
import { updatePayoutTransfer } from "@/features/payouts/db";
import { readCreatorSettlement } from "@/features/payouts/settlement";
import { extractStripeTransferFields } from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import type { Cents } from "@/lib/money";

/**
 * Mirrors a Stripe Transfer onto its payout. The Transfer already exists, so a
 * failed creator-currency read is logged and left for a later backfill.
 */
export async function recordTransferOnPayout({
  payoutId,
  stripeAccountId,
  transfer,
}: {
  payoutId: string;
  stripeAccountId: string;
  transfer: Stripe.Transfer;
}): Promise<{
  creatorAmountCents: Cents | null;
  creatorCurrency: string | null;
}> {
  let creatorAmountCents: Cents | null = null;
  let creatorCurrency: string | null = null;
  try {
    const settlement = await readCreatorSettlement({
      transfer,
      stripeAccountId,
    });
    creatorAmountCents = settlement.creatorAmountCents;
    creatorCurrency = settlement.creatorCurrency;
  } catch (error) {
    logger.warn(
      { error, payoutId, transferId: transfer.id },
      "Could not read creator settlement after successful Transfer",
    );
  }

  const recorded = await updatePayoutTransfer(
    payoutId,
    transfer.id,
    extractStripeTransferFields(transfer),
    {
      creatorCurrency,
      creatorCurrencyAmount: creatorAmountCents,
    },
  );
  if (!recorded) {
    throw new Error(
      `Transfer ${transfer.id} is already linked to another payout, so payout ${payoutId} cannot record it`,
    );
  }

  return { creatorAmountCents, creatorCurrency };
}
