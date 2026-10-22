"use server";

/**
 * Drops every document from the Mongo collection `verification` after `Verification.id`
 * changed from an ObjectId to a plain string. Better Auth 1.7 writes reservation rows with
 * fixed non-ObjectId ids, and old rows with ObjectId `_id` values fail to read under the
 * string schema. Verification rows are short-lived tokens, so clearing them is the cheapest
 * safe path. Pending invite and password-reset links become invalid and need resending.
 * Idempotent: a second run finds nothing to delete.
 * Run with: `pnpm script:clear-verifications`
 */

import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const COLLECTION = "verification";

async function clear() {
  const result = (await db.$runCommandRaw({
    delete: COLLECTION,
    deletes: [{ q: {}, limit: 0 }],
  })) as { n?: number };

  logger.info(
    { collection: COLLECTION, deleted: result.n ?? 0 },
    "Cleared verification rows",
  );
}

clear()
  .catch((error) => {
    logger.error({ error }, "Clearing verification rows failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
