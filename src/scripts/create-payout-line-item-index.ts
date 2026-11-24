import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/**
 * Creates the unique index that allows one payout per line item. It is partial,
 * so payouts without a line item never collide. Prisma's `@unique` cannot
 * express a partial index, and `prisma db push` keeps an index it did not
 * create. Idempotent: a second run is a no-op. Fails with E11000 while any
 * line item still has two payouts, so run `pnpm script:find-duplicate-payouts`
 * first.
 *
 * Run with:
 *   pnpm script:create-payout-line-item-index
 */

async function main() {
  await db.$runCommandRaw({
    createIndexes: "payout",
    indexes: [
      {
        key: { lineItemId: 1 },
        name: "payout_lineItemId_unique",
        unique: true,
        partialFilterExpression: { lineItemId: { $type: "objectId" } },
      },
    ],
  });
  logger.info("Payout line item unique index is in place");
}

main()
  .catch((error) => {
    logger.error({ error }, "Creating the payout line item index failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
