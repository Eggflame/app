import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { assertReadOnly } from "@/scripts/read-only";
import { runGates } from "@/scripts/release-gates";

/**
 * The release job, run as a Cloud Run Job before each deploy (see
 * `.github/workflows/release-job.yaml`). `gates` runs the read-only checks
 * with a database user that cannot write, and exits with code 1 when any
 * check finds a problem. Details go to Cloud Logging only, because the
 * GitHub run log is public.
 *
 * Run with:
 *   pnpm tsx src/scripts/release-job.ts gates
 */

async function gates() {
  await assertReadOnly();
  const results = await runGates();
  for (const result of results) {
    if (result.problems === 0) {
      logger.info(result, "Release gate passed");
    } else {
      logger.error(result, "Release gate failed");
      process.exitCode = 1;
    }
  }
}

const PHASES: Record<string, () => Promise<void>> = { gates };

async function main() {
  const phase = PHASES[process.argv[2] ?? ""];
  if (!phase) {
    throw new Error(
      `Unknown phase "${process.argv[2] ?? ""}". Pass one of: ${Object.keys(PHASES).join(", ")}.`,
    );
  }
  await phase();
}

void main()
  .catch((error) => {
    logger.error({ error }, "Release job failed");
    process.exitCode = 1;
  })
  .then(() => db.$disconnect());
