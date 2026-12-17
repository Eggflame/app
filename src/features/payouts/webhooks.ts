import type Stripe from "stripe";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { emitAdminEvent } from "@/features/notifications/admin";
import { afterReply } from "@/lib/after-reply";
import { formatCurrency } from "@/lib/format";
import { logger } from "@/lib/logger";
import { asCents, sumCents } from "@/lib/money";
import { stripe } from "@/lib/stripe";
import {
  getCampaignIdsWithAvailableFunds,
  getPayoutById,
  getPayoutByTransferId,
  getPayoutWithCampaignByTransferId,
  updatePayoutStripeFields,
  updatePayoutTransfer,
  updatePayoutTransferReversal,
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
 * platform balance moved. The sweep runs after the reply, and a campaign that
 * fails does not stop the others.
 */
export async function handleBalanceAvailable() {
  const campaignIds = await getCampaignIdsWithAvailableFunds();
  if (campaignIds.length === 0) return;

  logger.info(
    { campaignIds },
    "Balance available, reconciling campaigns waiting on funds",
  );

  afterReply("balance.available sweep", async () => {
    for (const campaignId of campaignIds) {
      try {
        await reconcileCampaign(campaignId);
      } catch (err) {
        logger.error(
          { err, campaignId },
          "Balance sweep could not reconcile a campaign; continuing with the rest",
        );
      }
    }
  });
}

/**
 * Handle Stripe `transfer.reversed`. The transfer is re-read from Stripe and
 * its absolute `amount_reversed` is stored, so redelivery and out-of-order
 * delivery converge. The payout keeps its transfer id and is never paid again
 * automatically. Admins are told only when the stored amount changes.
 */
export async function handleTransferReversed(transferId: string) {
  const payout = await getPayoutWithCampaignByTransferId(transferId);
  if (!payout) {
    logger.info(
      { transferId },
      "Received transfer.reversed for unknown transfer",
    );
    return;
  }

  const transfer = await stripe.transfers.retrieve(transferId);
  const previous = asCents(payout.transferAmountReversed) ?? sumCents();
  const current = asCents(transfer.amount_reversed);
  if (payout.transferAmountReversed === current) return;

  await updatePayoutTransferReversal(payout.id, {
    transferAmountReversed: current,
    transferReversedAt:
      payout.transferReversedAt ?? (current > 0 ? new Date() : null),
  });

  logger.info(
    { payoutId: payout.id, transferId, amountReversed: current },
    "Mirrored transfer reversal",
  );

  if (current <= previous) return;
  await emitAdminEvent({
    type: "generic",
    title: `Creator transfer reversed for ${payout.campaign.name}`,
    body: `Stripe reversed ${formatCurrency(current, transfer.currency)} of the creator transfer. The payout keeps its transfer and is not paid again automatically.`,
    entity: "campaign",
    entityId: payout.campaign.id,
  });
}
