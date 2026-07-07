"use server";

import { revalidatePath } from "next/cache";
import { getPayoutCreatorLabels } from "@/features/payouts/db";
import { releasePayout } from "@/features/payouts/release-payout";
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
 * than thrown so one bad row doesn't abort the batch.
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

    const failures: BulkReleaseFailure[] = [];
    let succeeded = 0;

    for (const payoutId of ids) {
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

    logger.info(
      {
        attempted: ids.length,
        succeeded,
        failed: failures.length,
      },
      "Bulk release complete",
    );

    revalidatePath("/admin", "layout");
    return {
      attempted: ids.length,
      succeeded,
      failed: failures,
    };
  });
