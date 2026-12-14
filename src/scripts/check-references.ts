import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import {
  findBrokenReferences,
  formatBrokenReference,
} from "@/scripts/find-broken-references";
import { loadReferenceChecks } from "@/scripts/reference-checks";

/**
 * Lists every document whose required relation points at a missing document.
 * Read only. Loads ids with `select`, never `include`, because Prisma throws
 * on a missing required relation. Exits with code 1 when any reference is
 * broken. The release job runs the same check before each deploy.
 *
 * Run with:
 *   pnpm script:check-references
 */

async function main() {
  const checks = await loadReferenceChecks();
  const broken = findBrokenReferences(checks);

  for (const reference of broken) {
    logger.warn(formatBrokenReference(reference));
  }
  logger.info(
    `${broken.length} broken ${broken.length === 1 ? "reference" : "references"} across ${checks.length} relations`,
  );

  if (broken.length > 0) {
    process.exitCode = 1;
  }
}

void main()
  .catch((error) => {
    logger.error({ error }, "Reference check failed");
    process.exitCode = 1;
  })
  .then(() => db.$disconnect());
