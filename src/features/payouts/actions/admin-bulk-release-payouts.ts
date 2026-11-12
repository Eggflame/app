"use server";

import {
  isCampaignLocked,
  lockedReleaseMessage,
} from "@/features/campaigns/lock";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { getPayoutCreatorLabels } from "@/features/payouts/db";
import { hasTransfer, releasePayout } from "@/features/payouts/release-payout";
import { bulkReleasePayoutIdsSchema } from "@/features/payouts/schema";
import { logger } from "@/lib/logger";
import { adminActionClient } from "@/lib/safe-action";

export type BulkReleaseFailure = {
  payoutId: string;
  creatorName: string;
  reason: string;
};

export type BulkReleaseResult = {
  attempted: number;
  succeeded: number;
  failed: BulkReleaseFailure[];
};

/**
 * Releases each payout via `releasePayout`. Failures are aggregated rather
 * than thrown so one bad row doesn't abort the batch. Every campaign touched
 * by a fired transfer (`released` / `already_released` / `issuance_failed`)
 * reconciles once afterward, since one of these may be the last payout
 * blocking completion.
 */
export const adminBulkReleasePayoutsAction = adminActionClient
  .inputSchema(bulkReleasePayoutIdsSchema)
  .action(async ({ parsedInput }): Promise<BulkReleaseResult> => {
    const ids = Array.from(new Set(parsedInput.payoutIds));

    const labels = await getPayoutCreatorLabels(ids);
    const nameById = new Map(
      labels.map((p) => [
        p.id,
        p.lineItem?.creator.organization.name ?? "Unknown creator",
      ]),
    );
    const campaignIdById = new Map(labels.map((p) => [p.id, p.campaignId]));
    const lockMessageById = new Map(
      labels
        .filter((p) => isCampaignLocked(p.campaign))
        .map((p) => [p.id, lockedReleaseMessage(p.campaign)]),
    );

    const failures: BulkReleaseFailure[] = [];
    const reconcileCampaignIds = new Set<string>();
    let succeeded = 0;

    for (const payoutId of ids) {
      const lockMessage = lockMessageById.get(payoutId);
      if (lockMessage) {
        failures.push({
          payoutId,
          creatorName: nameById.get(payoutId) ?? "Unknown creator",
          reason: lockMessage,
        });
        continue;
      }
      try {
        const result = await releasePayout({ payoutId });
        switch (result.kind) {
          case "released":
          case "already_released":
            succeeded++;
            break;
          case "deferred":
          case "ineligible":
          case "issuance_failed":
          case "transfer_failed":
            failures.push({
              payoutId,
              creatorName: nameById.get(payoutId) ?? "Unknown creator",
              reason: result.reason,
            });
            break;
        }
        if (hasTransfer(result)) {
          const campaignId = campaignIdById.get(payoutId);
          if (campaignId) reconcileCampaignIds.add(campaignId);
        }
      } catch (error) {
        logger.error(
          { error, payoutId },
          "Bulk release: payout threw unexpectedly",
        );
        failures.push({
          payoutId,
          creatorName: nameById.get(payoutId) ?? "Unknown creator",
          reason: error instanceof Error ? error.message : "Unexpected failure",
        });
      }
    }

    for (const campaignId of reconcileCampaignIds) {
      try {
        await reconcileCampaign(campaignId);
      } catch (error) {
        logger.error(
          { error, campaignId },
          "reconcileCampaign after bulk payout release threw",
        );
      }
    }

    logger.info(
      {
        attempted: ids.length,
        succeeded,
        failed: failures.length,
      },
      "Bulk release complete",
    );
    return {
      attempted: ids.length,
      succeeded,
      failed: failures,
    };
  });
