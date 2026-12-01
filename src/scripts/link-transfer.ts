import "dotenv/config";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import {
  checkTransferLink,
  linkPayoutTransfer,
} from "@/features/payouts/link-transfer";
import { extractStripeTransferFields } from "@/features/payouts/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/**
 * Attaches a Stripe Transfer created outside the app (typically by hand in the
 * Stripe dashboard) to a pending payout through `linkPayoutTransfer`, then
 * reconciles the campaign. The admin payout page offers the same step without
 * `--draft` and `--dry-run`.
 *
 * Run with:
 *   pnpm tsx src/scripts/link-transfer.ts <payoutId> <stripeTransferId> [--nl-vat] [--draft] [--dry-run]
 *
 * `--nl-vat` forces the `nl_vat_inclusive` treatment for a Dutch VAT-registered
 * business creator whose transfer amount already includes 21% VAT.
 *
 * `--draft` stops once the self-billed invoice exists as a draft on the
 * creator's connected account, so it can be reviewed in the Stripe dashboard
 * before `pnpm script:finalize-self-billed <payoutId>` finalizes it.
 *
 * `--dry-run` runs the guards and logs the settlement preview without writing.
 */

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const nlVat = args.includes("--nl-vat");
  const draft = args.includes("--draft");
  const [payoutId, transferId] = args.filter((a) => !a.startsWith("--"));
  if (!payoutId || !transferId) {
    throw new Error(
      "Usage: pnpm tsx src/scripts/link-transfer.ts <payoutId> <stripeTransferId> [--nl-vat] [--draft] [--dry-run]",
    );
  }
  const vatTreatment = nlVat ? "nl_vat_inclusive" : undefined;

  if (dryRun) {
    const check = await checkTransferLink({ payoutId, transferId });
    if (check.kind === "rejected") {
      throw new Error(check.reason);
    }
    logger.info(
      {
        payoutId,
        campaignId: check.payout.campaignId,
        transferId,
        transfer: extractStripeTransferFields(check.transfer),
        lineItem: {
          amount: check.payout.lineItem?.amount,
          currency: check.payout.currency ?? check.payout.campaign.currency,
        },
        creatorSettlement: check.settlement,
        vatTreatment: vatTreatment ?? "derived",
        draft,
      },
      "[dry-run] Would link transfer to payout; no changes written",
    );
    return;
  }

  const result = await linkPayoutTransfer({
    payoutId,
    transferId,
    vatTreatment,
    issuance: draft ? "draft" : "issue",
  });

  switch (result.kind) {
    case "rejected":
      throw new Error(result.reason);
    case "issuance_failed":
      logger.error(
        { payoutId, transferId },
        "Self-billed invoice issuance failed; transfer link kept, retry from the admin UI",
      );
      break;
    case "linked":
      logger.info(
        { payoutId, stripeInvoiceId: result.stripeInvoiceId },
        draft
          ? "Self-billed invoice drafted; review it on the connected account, then run pnpm script:finalize-self-billed <payoutId>"
          : "Self-billed invoice issued",
      );
      break;
  }

  await reconcileCampaign(result.campaignId);

  logger.info({ payoutId, transferId }, "Transfer linked to payout");
}

main()
  .catch((error) => {
    logger.error({ error }, "Transfer link failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
