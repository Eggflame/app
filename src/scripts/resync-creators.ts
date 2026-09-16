import "dotenv/config";
import { getCreatorsWithStripeAccounts } from "@/features/creators/db";
import { getStripeAccount } from "@/features/creators/stripe";
import {
  deriveTaxFieldsFromAccount,
  handleAccountUpdated,
} from "@/features/creators/webhooks";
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

export async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");

  const creators = await getCreatorsWithStripeAccounts();

  logger.info(
    { count: creators.length, dryRun },
    dryRun
      ? "[dry-run] Resyncing creators from Stripe"
      : "Resyncing creators from Stripe",
  );

  for (const creator of creators) {
    if (!creator.stripeAccountId) {
      continue;
    }

    if (dryRun) {
      const account = await getStripeAccount(creator.stripeAccountId);
      const { taxIdTypes, taxCountry } = deriveTaxFieldsFromAccount(account);
      logger.info(
        {
          creatorId: creator.id,
          name: creator.name,
          stripeAccountId: creator.stripeAccountId,
          taxIdTypes,
          taxCountry,
        },
        "[dry-run] Would resync creator",
      );
      continue;
    }

    await handleAccountUpdated(creator.stripeAccountId);
  }

  logger.info({ count: creators.length, dryRun }, "Resync complete");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .catch((error) => {
      logger.error({ error }, "Creator resync failed");
      process.exitCode = 1;
    })
    .finally(async () => {
      await db.$disconnect();
    });
}
