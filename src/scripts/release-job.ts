import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { loadTasks } from "@/release-tasks";
import { assertReadOnly } from "@/scripts/read-only";
import { runGates } from "@/scripts/release-gates";
import {
  planDigest,
  planTasks,
  runTasks,
  withTaskDb,
} from "@/scripts/release-tasks";
import { assertTaskPrivileges } from "@/scripts/task-privileges";
import { syncWebhooksPhase } from "@/scripts/webhook-sync";

/**
 * The release job, run as a Cloud Run Job before each deploy (see
 * `.github/workflows/release-job.yaml`). `gates` runs the read-only checks
 * with a database user that cannot write, and exits with code 1 when any
 * check finds a problem. `sync-webhooks` adds the events the webhook routes
 * handle to the Stripe account's endpoints; it needs `STRIPE_API_KEY` and
 * `STRIPE_KEY_MODE`, and no database. `tasks-plan` dry-runs every pending
 * task in `src/release-tasks/` with the read-only user and logs the plan and
 * its digest. `tasks-run` runs them after the approval, with the tasks' own
 * user, only when a new dry run has the digest in `RELEASE_PLAN_DIGEST`.
 * Details go to Cloud Logging only, because the GitHub run log is public.
 *
 * Run with:
 *   pnpm tsx src/scripts/release-job.ts gates
 *   pnpm tsx src/scripts/release-job.ts tasks-plan
 *   RELEASE_PLAN_DIGEST=<digest> pnpm tsx src/scripts/release-job.ts tasks-run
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

async function tasksPlan() {
  try {
    await assertReadOnly();
    const planned = await withTaskDb((data) => planTasks(data, loadTasks()));
    for (const { id, change, count } of planned) {
      logger.info({ task: id, change, count }, "Release task planned");
    }
    logger.info(
      {
        releasePlanDigest: planDigest(planned),
        releasePlanTasks: planned.map(({ id, change }) => ({ id, change })),
      },
      "Release plan",
    );
  } finally {
    await db.$disconnect();
  }
}

async function tasksRun() {
  try {
    const tasks = loadTasks();
    await assertTaskPrivileges(tasks);
    const ran = await withTaskDb((data) =>
      runTasks(data, tasks, process.env.RELEASE_PLAN_DIGEST ?? ""),
    );
    logger.info({ tasks: ran.length }, "Release tasks finished");
  } finally {
    await db.$disconnect();
  }
}

const PHASES: Record<string, () => Promise<void>> = {
  gates,
  "tasks-plan": tasksPlan,
  "tasks-run": tasksRun,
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
