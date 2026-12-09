"use server";

/**
 * Renames the Mongo collection `creator_invoice` → `self_billed_invoice` to match the
 * renamed Prisma model `CreatorInvoice` → `SelfBilledInvoice`.
 * Idempotent: skips when the source collection is empty or absent, or when the destination
 * already has rows.
 * Run with: `pnpm tsx src/scripts/rename-creator-invoice-collection.ts`
 */

import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const SOURCE = "creator_invoice";
const TARGET = "self_billed_invoice";

async function countDocs(collection: string): Promise<number> {
  try {
    const result = (await db.$runCommandRaw({
      count: collection,
    })) as { n?: number; ok?: number };
    return typeof result.n === "number" ? result.n : 0;
  } catch (error) {
    // `count` on a missing collection returns ns-not-found; treat as 0.
    logger.warn(
      { collection, error: (error as Error).message },
      "count failed; assuming collection is missing",
    );
    return 0;
  }
}

async function migrate() {
  const targetCount = await countDocs(TARGET);
  if (targetCount > 0) {
    logger.info(
      { collection: TARGET, count: targetCount },
      "Target collection already populated; nothing to do",
    );
    return;
  }

  const sourceCount = await countDocs(SOURCE);
  if (sourceCount === 0) {
    logger.info(
      { collection: SOURCE },
      "Source collection is empty or missing; nothing to migrate",
    );
    return;
  }

  logger.info(
    { source: SOURCE, target: TARGET, count: sourceCount },
    "Copying documents to new collection",
  );

  await db.$runCommandRaw({
    aggregate: SOURCE,
    pipeline: [{ $out: TARGET }],
    cursor: {},
  });

  const copied = await countDocs(TARGET);
  if (copied !== sourceCount) {
    throw new Error(
      `Copy verification failed: expected ${sourceCount} docs in ${TARGET}, found ${copied}`,
    );
  }

  logger.info(
    { source: SOURCE, target: TARGET, count: copied },
    "Copy verified; dropping old collection",
  );

  await db.$runCommandRaw({ drop: SOURCE });

  logger.info("Migration complete");
}

void migrate()
  .catch((error) => {
    logger.error({ error }, "Migration failed");
    process.exitCode = 1;
  })
  .then(() => db.$disconnect());
