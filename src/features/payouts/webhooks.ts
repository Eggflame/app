import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import {
  getPayoutByTransferId,
  getUnlinkedPayoutByDestination,
  updatePayoutTransfer,
} from "./db";

export async function handleTransferUpdate(transfer: Stripe.Transfer) {
  const payout = await getPayoutByTransferId(transfer.id);

  if (!payout) {
    const campaignId = transfer.metadata?.campaignId;
    if (campaignId) {
      const destination =
        typeof transfer.destination === "string"
          ? transfer.destination
          : transfer.destination?.id;

      if (destination) {
        const unlinkedPayout = await getUnlinkedPayoutByDestination(
          campaignId,
          destination,
          transfer.amount,
        );

        if (unlinkedPayout) {
          await updatePayoutTransfer(unlinkedPayout.id, transfer.id);
          logger.info(
            { payoutId: unlinkedPayout.id, transferId: transfer.id },
            "Linked transfer to payout via metadata",
          );
          return;
        }
      }
    }

    logger.warn(
      { transferId: transfer.id },
      "Received transfer event for unknown payout",
    );
    return;
  }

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
