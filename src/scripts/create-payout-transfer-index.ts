import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import {
  createPayoutTransferIndex,
  findDuplicatePayoutTransfers,
} from "@/scripts/duplicate-payout-transfers";

/**
 * Creates the unique index that allows one payout per Stripe transfer. It is
 * partial and covers string values only, so payouts with no transfer, or with
 * a transfer cleared to null, never collide. Prisma's `@unique` cannot express
 * a partial index, and `prisma db push` keeps an index it did not create.
 * Idempotent: a second run is a no-op. Refuses to run while any transfer is
 * held by two payouts; resolve those by hand first (see
 * `pnpm script:find-duplicate-payout-transfers`).
 *
 * Run with:
 *   pnpm script:create-payout-transfer-index
 */

async function main() {
  const duplicates = await findDuplicatePayoutTransfers();
  if (duplicates.length > 0) {
    for (const duplicate of duplicates) {
      logger.warn(duplicate, "Transfer is held by more than one payout");
    }
    throw new Error(
      "Some transfers are held by more than one payout. Resolve them, then run this script again.",
    );
  }
  await createPayoutTransferIndex();
  logger.info("Payout transfer unique index is in place");
}

main()
  .catch((error) => {
    logger.error({ error }, "Creating the payout transfer index failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
