"use server";

import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_RELEASE_MESSAGE,
} from "@/features/campaigns/lock";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { getPayoutCampaign } from "@/features/payouts/db";
import { hasTransfer, releasePayout } from "@/features/payouts/release-payout";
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
    const campaign = await getPayoutCampaign(parsedInput.payoutId);
    if (campaign && isCampaignLocked(campaign)) {
      throw new ActionError(LOCKED_CAMPAIGN_RELEASE_MESSAGE);
    }

    const result = await releasePayout({ payoutId: parsedInput.payoutId });

    if (hasTransfer(result)) {
      if (campaign) {
        try {
          await reconcileCampaign(campaign.id);
        } catch (error) {
          logger.error(
            { error, campaignId: campaign.id, payoutId: parsedInput.payoutId },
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
