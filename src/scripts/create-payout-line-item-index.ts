import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import task from "@/release-tasks/0001-payout-line-item-index";
import { withTaskDb } from "@/scripts/release-tasks";

/**
 * Runs the release task `0001-payout-line-item-index` outside the release job,
 * for databases the job never reaches: tests, the sandbox and previews.
 * Production and the devserver get it from the job. Idempotent. Fails while
 * any line item still has two payouts.
 *
 * Run with:
 *   pnpm script:create-payout-line-item-index
 */

async function main() {
  await withTaskDb((data) => task.run(data));
  logger.info("Payout line item unique index is in place");
}

void main()
  .catch((error) => {
    logger.error({ error }, "Creating the payout line item index failed");
    process.exitCode = 1;
  })
  .then(() => db.$disconnect());
