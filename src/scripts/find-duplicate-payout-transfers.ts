import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { findDuplicatePayoutTransfers } from "@/scripts/duplicate-payout-transfers";

/**
 * Lists every Stripe transfer held by more than one payout. Read only. Exits
 * with code 1 when any exist, because the unique index from
 * `pnpm script:create-payout-transfer-index` cannot be built until an admin
 * resolves them by hand.
 *
 * Run with:
 *   pnpm script:find-duplicate-payout-transfers
 */

async function main() {
  const reports = await findDuplicatePayoutTransfers();
  for (const report of reports) {
    logger.warn(report, "Transfer is held by more than one payout");
  }
  logger.info(
    { transfersWithDuplicates: reports.length },
    "Duplicate payout transfer check finished",
  );
  if (reports.length > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    logger.error({ error }, "Duplicate payout transfer check failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
