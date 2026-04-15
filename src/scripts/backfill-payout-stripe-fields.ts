/**
 * Backfill script: Populate denormalized Stripe transfer fields on existing Payout records.
 *
 * Idempotent — only processes payouts that have a stripeTransferId but no stripeTransferAmount.
 *
 * Usage: pnpm tsx src/scripts/backfill-payout-stripe-fields.ts
 */

import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

async function backfillPayoutStripeFields() {
  const payouts = await db.payout.findMany({
    where: {
      stripeTransferId: { not: null },
      stripeTransferAmount: undefined,
    },
    select: { id: true, stripeTransferId: true },
  });

  logger.info(
    { count: payouts.length },
    "Backfilling Stripe transfer fields for payouts",
  );

  let updated = 0;
  let failed = 0;

  for (const payout of payouts) {
    if (!payout.stripeTransferId) continue;

    try {
      const transfer = await stripe.transfers.retrieve(
        payout.stripeTransferId,
      );

      await db.payout.update({
        where: { id: payout.id },
        data: {
          stripeTransferAmount: transfer.amount,
          stripeTransferCurrency: transfer.currency,
          stripeTransferCreatedAt: new Date(transfer.created * 1000),
        },
      });

      updated++;
    } catch (error) {
      failed++;
      logger.error(
        {
          error,
          payoutId: payout.id,
          stripeTransferId: payout.stripeTransferId,
        },
        "Failed to backfill payout",
      );
    }
  }

  logger.info(
    { updated, failed, total: payouts.length },
    "Payout backfill complete",
  );
}

backfillPayoutStripeFields()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error({ error }, "Payout backfill script failed");
    process.exit(1);
  });
