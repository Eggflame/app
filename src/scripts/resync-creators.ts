import "dotenv/config";
import { resyncCreators } from "@/features/creators/resync";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/**
 * Re-derives `taxIdTypes` and `taxCountry` for every creator with a Stripe
 * Connect account, the same way `handleAccountUpdated` does for a live
 * webhook. Use this once after a change to what gets denormalized from the
 * account's identity.
 *
 * Run with:
 *   pnpm script:resync-creators [--dry-run]
 *
 * `--dry-run` fetches each account and logs what would be written, without
 * updating the database.
 */

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");

  await resyncCreators({ dryRun });
}

main()
  .catch((error) => {
    logger.error({ error }, "Creator resync failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
