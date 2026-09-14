"use server";

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { getPayoutCampaignId } from "@/features/payouts/db";
import { releasePayout } from "@/features/payouts/release-payout";
import { releaseSinglePayoutSchema } from "@/features/payouts/schema";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

/**
 * Manual single-payout release. Thin wrapper around `releasePayout`;
 * translates `deferred`/`ineligible`/`issuance_failed` outcomes into ActionErrors.
 * A Transfer that fired (`released` / `already_released` / `issuance_failed`)
 * reconciles the campaign afterward, since this may be the last payout that
 * was blocking completion.
 */
export const adminReleaseSinglePayoutAction = adminActionClient
  .inputSchema(releaseSinglePayoutSchema)
  .action(async ({ parsedInput }) => {
    const result = await releasePayout({ payoutId: parsedInput.payoutId });

    if (
      result.kind === "released" ||
      result.kind === "already_released" ||
      result.kind === "issuance_failed"
    ) {
      const campaignId = await getPayoutCampaignId(parsedInput.payoutId);
      if (campaignId) {
        try {
          await reconcileCampaign(campaignId);
        } catch (error) {
          logger.error(
            { error, campaignId, payoutId: parsedInput.payoutId },
            "reconcileCampaign after manual payout release threw",
          );
        }
      }
    }

    switch (result.kind) {
      case "released":
        return {
          payoutId: result.payoutId,
          transferId: result.transferId,
          amount: result.amountCents,
        };
      case "already_released":
        return {
          payoutId: result.payoutId,
          transferId: result.transferId,
          amount: 0,
        };
      case "deferred":
      case "ineligible":
      case "issuance_failed":
      case "transfer_failed":
        throw new ActionError(result.reason);
    }
  });
