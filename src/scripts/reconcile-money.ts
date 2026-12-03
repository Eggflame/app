import "dotenv/config";
import { runReconciler } from "@/features/money-reconciler/run";
import { db } from "@/lib/prisma";

/**
 * Compares every campaign (or one) with live Stripe state and prints each
 * mismatch. Read only: it never writes to MongoDB or Stripe. Exit code 1 when
 * any mismatch exists, 2 when it refuses to run.
 *
 * Run with:
 *   pnpm script:reconcile-money [--campaign <id>] [--json] [--confirm-live]
 */

runReconciler({
  argv: process.argv.slice(2),
  env: process.env,
  write: (line) => console.log(line),
})
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 2;
  })
  .finally(async () => {
    await db.$disconnect();
  });
