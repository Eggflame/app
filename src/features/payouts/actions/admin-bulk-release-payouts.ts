"use server";

import { releasePayoutCore } from "@/features/payouts/release-payout";
import { bulkReleasePayoutIdsSchema } from "@/features/payouts/schema";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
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
 * Releases each payout in the input list through the same
 * `releasePayoutCore` path used by the manual single-release action and
 * the auto-mode webhook. Idempotency keys are derived from the payout
 * id inside `releasePayoutCore`, so re-running this with overlapping
 * inputs never double-transfers.
 *
 * Per-payout outcomes are aggregated rather than thrown so a single
 * failing row doesn't abort the rest of the batch. The toast on the
 * client uses `{ succeeded, failed }` to render a "Released N of M"
 * summary and list the failures by creator + reason.
 */
export const adminBulkReleasePayoutsAction = adminActionClient
  .inputSchema(bulkReleasePayoutIdsSchema)
  .action(async ({ parsedInput }): Promise<BulkReleaseResult> => {
    const ids = Array.from(new Set(parsedInput.payoutIds));

    // One read up-front so we can label failures with the creator's
    // name without hitting the DB again on every loop iteration.
    const labels = await db.payout.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        lineItem: {
          select: {
            creator: { select: { organization: { select: { name: true } } } },
          },
        },
      },
    });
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
        const result = await releasePayoutCore({ payoutId });
        switch (result.kind) {
          case "released":
          case "already_released":
            succeeded++;
            break;
          case "deferred":
          case "ineligible":
          case "issuance_failed":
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

    return {
      attempted: ids.length,
      succeeded,
      failed: failures,
    };
  });
