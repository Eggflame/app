import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { assertReadOnly } from "@/scripts/read-only";
import { runGates } from "@/scripts/release-gates";
import { syncWebhooksPhase } from "@/scripts/webhook-sync";

/**
 * The release job, run as a Cloud Run Job before each deploy (see
 * `.github/workflows/release-job.yaml`). `gates` runs the read-only checks
 * with a database user that cannot write, and exits with code 1 when any
 * check finds a problem. `sync-webhooks` adds the events the webhook routes
 * handle to the Stripe account's endpoints; it needs `STRIPE_API_KEY` and
 * `STRIPE_KEY_MODE`, and no database. Details go to Cloud Logging only,
 * because the GitHub run log is public.
 *
 * Run with:
 *   pnpm tsx src/scripts/release-job.ts gates
 *   STRIPE_KEY_MODE=test pnpm tsx src/scripts/release-job.ts sync-webhooks
 */

async function gates() {
  try {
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
  } finally {
    await db.$disconnect();
  }
}

const PHASES: Record<string, () => Promise<void>> = {
  gates,
  "sync-webhooks": () => syncWebhooksPhase(),
};

async function main() {
  const phase = PHASES[process.argv[2] ?? ""];
  if (!phase) {
    throw new Error(
      `Unknown phase "${process.argv[2] ?? ""}". Pass one of: ${Object.keys(PHASES).join(", ")}.`,
    );
  }
  await phase();
}

main().catch((error) => {
  logger.error({ error }, "Release job failed");
  process.exitCode = 1;
});
