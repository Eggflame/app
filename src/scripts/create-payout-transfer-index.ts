import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import task from "@/release-tasks/0002-payout-transfer-index";
import { withTaskDb } from "@/scripts/release-tasks";

/**
 * Runs the release task `0002-payout-transfer-index` outside the release job,
 * for databases the job never reaches: tests, the sandbox and previews.
 * Production and the devserver get it from the job. Idempotent. Refuses to
 * run while any transfer is held by two payouts.
 *
 * Run with:
 *   pnpm script:create-payout-transfer-index
 */

async function main() {
  await withTaskDb((data) => task.run(data));
  logger.info("Payout transfer unique index is in place");
}

void main()
  .catch((error) => {
    logger.error({ error }, "Creating the payout transfer index failed");
    process.exitCode = 1;
  })
  .then(() => db.$disconnect());
