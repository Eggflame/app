import { getPayoutsWithUnrecordedTransferAttempt } from "@/features/payouts/db";
import { recordTransferOnPayout } from "@/features/payouts/record-transfer";
import { findTransferForPayout } from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";

export const UNCONFIRMED_TRANSFER_MESSAGE =
  "Could not confirm whether a creator payout was already sent. Try again.";

export type UnrecordedTransferCheck =
  | { kind: "clear" }
  | { kind: "linked"; transferIds: string[] }
  | { kind: "unconfirmed" };

/**
 * A payout with a recorded transfer attempt may hold a Transfer that never
 * reached the database. Before a void or cancel removes the campaign's
 * payouts, look each one up on Stripe and link what exists. `linked` and
 * `unconfirmed` both mean the caller must refuse. See
 * docs/domain/billing.md § Release flow.
 */
export async function linkUnrecordedTransfers(
  campaignId: string,
): Promise<UnrecordedTransferCheck> {
  const payouts = await getPayoutsWithUnrecordedTransferAttempt(campaignId);

  const transferIds: string[] = [];
  let unconfirmed = false;
  for (const payout of payouts) {
    const stripeAccountId = payout.lineItem?.creator?.stripeAccountId;
    if (!stripeAccountId) {
      logger.warn(
        { campaignId, payoutId: payout.id },
        "Cannot look up a Stripe Transfer for a payout whose creator has no Stripe account",
      );
      unconfirmed = true;
      continue;
    }
    try {
      const transfer = await findTransferForPayout({
        destination: stripeAccountId,
        payoutId: payout.id,
        attemptedAt: payout.transferAttemptedAt,
      });
      if (!transfer) continue;
      await recordTransferOnPayout({
        payoutId: payout.id,
        stripeAccountId,
        transfer,
      });
      logger.warn(
        { campaignId, payoutId: payout.id, transferId: transfer.id },
        "Linked a Stripe Transfer from an earlier attempt that was never recorded",
      );
      transferIds.push(transfer.id);
    } catch (error) {
      logger.error(
        { error, campaignId, payoutId: payout.id },
        "Looking up an earlier Stripe Transfer failed",
      );
      unconfirmed = true;
    }
  }

  if (transferIds.length > 0) return { kind: "linked", transferIds };
  return unconfirmed ? { kind: "unconfirmed" } : { kind: "clear" };
}
