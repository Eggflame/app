import { getCreatorsWithStripeAccounts } from "@/features/creators/db";
import { getStripeAccount } from "@/features/creators/stripe";
import {
  deriveTaxFieldsFromAccount,
  handleAccountUpdated,
} from "@/features/creators/webhooks";
import { logger } from "@/lib/logger";

export async function resyncCreators({ dryRun }: { dryRun: boolean }) {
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
