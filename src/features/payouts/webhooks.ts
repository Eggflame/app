import type Stripe from "stripe";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { logger } from "@/lib/logger";
import {
  getCampaignIdsWithAvailableFunds,
  getPayoutById,
  getPayoutByTransferId,
  updatePayoutStripeFields,
  updatePayoutTransfer,
} from "./db";
import { extractStripeTransferFields } from "./stripe";

export async function handleTransferUpdate(transfer: Stripe.Transfer) {
  const payout = await getPayoutByTransferId(transfer.id);

  if (!payout) {
    const payoutId = transfer.metadata.payout_id;
    const unlinkedPayout = payoutId ? await getPayoutById(payoutId) : null;

    // Only link a payout that isn't already pointed at a different transfer.
    if (unlinkedPayout && !unlinkedPayout.stripeTransferId) {
      const linked = await updatePayoutTransfer(
        unlinkedPayout.id,
        transfer.id,
        extractStripeTransferFields(transfer),
      );
      if (!linked) {
        logger.warn(
          { payoutId: unlinkedPayout.id, transferId: transfer.id },
          "Transfer is already linked to another payout",
        );
        return;
      }
      logger.info(
        { payoutId: unlinkedPayout.id, transferId: transfer.id },
        "Linked transfer to payout via metadata",
      );
      return;
    }

    logger.warn(
      { transferId: transfer.id },
      "Received transfer event for unknown payout",
    );
    return;
  }

  await updatePayoutStripeFields(
    payout.id,
    extractStripeTransferFields(transfer),
  );

  logger.info(
    {
      payoutId: payout.id,
      transferId: transfer.id,
      amount: transfer.amount,
      currency: transfer.currency,
    },
    "Transfer updated",
  );
}

/**
 * Handle Stripe `balance.available`. The event carries no invoice reference, so
 * this sweeps every campaign with an unreleased auto-mode payout on a paid
 * invoice and lets `reconcileCampaign` retry the transfer now that the
 * platform balance moved.
 */
export async function handleBalanceAvailable() {
  const campaignIds = await getCampaignIdsWithAvailableFunds();
  if (campaignIds.length === 0) return;

  logger.info(
    { campaignIds },
    "Balance available, reconciling campaigns waiting on funds",
  );

  for (const campaignId of campaignIds) {
    await reconcileCampaign(campaignId);
  }
}
