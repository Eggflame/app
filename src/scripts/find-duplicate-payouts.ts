import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import {
  DUPLICATE_PAYOUTS_PIPELINE,
  type DuplicatePayoutGroup,
  toDuplicatePayoutReports,
} from "@/scripts/duplicate-payouts";

/**
 * Lists every line item with more than one payout, with its campaign and, per
 * payout, its id, creation time, Stripe transfer and self-billing status. Read
 * only. Exits with code 1 when any line item has duplicates, because the
 * unique index from `pnpm script:create-payout-line-item-index` cannot be
 * built until an admin resolves them by hand.
 *
 * Run with:
 *   pnpm script:find-duplicate-payouts
 */

async function main() {
  const groups = (await db.payout.aggregateRaw({
    pipeline: DUPLICATE_PAYOUTS_PIPELINE,
  })) as unknown as DuplicatePayoutGroup[];

  const reports = toDuplicatePayoutReports(groups);
  for (const report of reports) {
    logger.warn(report, "Line item has more than one payout");
  }
  logger.info(
    { lineItemsWithDuplicates: reports.length },
    "Duplicate payout check finished",
  );
  if (reports.length > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    logger.error({ error }, "Duplicate payout check failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
