import "dotenv/config";
import { logger } from "@/lib/logger";
import { readWebhookPlan } from "@/scripts/webhook-sync";

/**
 * Shows what the release job's webhook sync would change on the Stripe
 * account of `STRIPE_API_KEY`, without changing it. Exits with code 1 when an
 * endpoint misses a handled event, when a route has no enabled endpoint, or
 * when a destination does not listen to `@self`.
 *
 * Run with:
 *   pnpm script:check-webhook-events
 */

async function main() {
  const { updates, problems } = await readWebhookPlan();
  for (const { route, url, added } of updates) {
    logger.warn(
      { route, url, missing: added },
      "Endpoint misses handled events",
    );
  }
  for (const problem of problems) {
    logger.warn(problem, "Webhook route needs a person");
  }
  if (updates.length > 0 || problems.length > 0) {
    process.exitCode = 1;
  } else {
    logger.info("Every webhook endpoint sends every handled event");
  }
}

main().catch((error) => {
  logger.error({ error }, "Webhook event check failed");
  process.exitCode = 1;
});
