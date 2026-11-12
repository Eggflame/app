"use server";

import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import {
  approveDeliverable,
  getDeliverableLegalityContext,
} from "@/features/deliverables/db";
import { bulkDeliverableIdsSchema } from "@/features/deliverables/schema";
import { canApprove } from "@/features/deliverables/status";
import { logger } from "@/lib/logger";
import { adminActionClient } from "@/lib/safe-action";

export type BulkApproveFailure = {
  deliverableId: string;
  reason: string;
};

export type BulkApproveResult = {
  attempted: number;
  succeeded: number;
  failed: BulkApproveFailure[];
};

/**
 * Approves each deliverable and reconciles its campaign. Failures are
 * aggregated rather than thrown so one bad row doesn't abort the batch.
 */
export const adminBulkApproveDeliverablesAction = adminActionClient
  .inputSchema(bulkDeliverableIdsSchema)
  .action(async ({ parsedInput }): Promise<BulkApproveResult> => {
    const ids = Array.from(new Set(parsedInput.deliverableIds));

    const failures: BulkApproveFailure[] = [];
    const campaignIds = new Set<string>();
    let succeeded = 0;

    for (const deliverableId of ids) {
      try {
        const ctx = await getDeliverableLegalityContext(deliverableId);
        if (!ctx) {
          failures.push({ deliverableId, reason: "Deliverable not found" });
          continue;
        }
        if (ctx.status === "approved") {
          succeeded++;
          continue;
        }
        if (!canApprove({ campaignStatus: ctx.campaignStatus })) {
          failures.push({
            deliverableId,
            reason:
              "Deliverables can only be approved while the campaign is active.",
          });
          continue;
        }
        if (
          isCampaignLocked({
            status: ctx.campaignStatus,
            archivedAt: ctx.campaignArchivedAt,
          })
        ) {
          failures.push({ deliverableId, reason: LOCKED_CAMPAIGN_MESSAGE });
          continue;
        }

        const count = await approveDeliverable(deliverableId);
        if (count === 0) {
          failures.push({
            deliverableId,
            reason: "Deliverable changed since it was loaded",
          });
          continue;
        }
        succeeded++;
        campaignIds.add(ctx.campaignId);
      } catch (error) {
        logger.error(
          { error, deliverableId },
          "Bulk approve: deliverable threw unexpectedly",
        );
        failures.push({
          deliverableId,
          reason: error instanceof Error ? error.message : "Unexpected failure",
        });
      }
    }

    // Approval is one of the two gates: reconcile auto-releases the payout and
    // auto-completes the campaign if the invoice is already paid. Idempotent and
    // best-effort — the invoice.paid webhook reconciles again if this is skipped.
    for (const campaignId of campaignIds) {
      try {
        await reconcileCampaign(campaignId);
      } catch (error) {
        logger.error(
          { error, campaignId },
          "reconcileCampaign after bulk approval threw; the invoice.paid webhook will retry",
        );
      }
    }

    logger.info(
      {
        attempted: ids.length,
        succeeded,
        failed: failures.length,
      },
      "Bulk approve complete",
    );
    return {
      attempted: ids.length,
      succeeded,
      failed: failures,
    };
  });
