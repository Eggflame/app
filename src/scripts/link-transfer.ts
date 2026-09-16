import "dotenv/config";
import { reconcileCampaign } from "@/features/campaigns/reconcile";
import {
  getPayoutByTransferId,
  getPayoutForRelease,
  setPayoutSelfBillingStatus,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { readCreatorSettlement } from "@/features/payouts/settlement";
import {
  extractStripeTransferFields,
  tagTransferWithPayout,
} from "@/features/payouts/stripe";
import {
  draftForPayout,
  issueForPayout,
} from "@/features/self-billed-invoices/issue-for-payout";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

/**
 * Attaches a Stripe Transfer that was created outside the app (typically by
 * hand in the Stripe dashboard) to a pending payout, then finishes what
 * `releasePayout` would have done after its own transfer step: records the
 * transfer and the creator-side landed amount, tags the transfer with our
 * metadata, issues the self-billed invoice, and reconciles the campaign so it
 * can complete.
 *
 * Run with:
 *   pnpm tsx src/scripts/link-transfer.ts <payoutId> <stripeTransferId> [--nl-vat] [--draft] [--dry-run]
 *
 * `--nl-vat` forces the `nl_vat_inclusive` treatment for a Dutch VAT-registered
 * business creator whose transfer amount already includes 21% VAT, so the
 * invoice shows the VAT split instead of the reverse charge text.
 *
 * `--draft` stops once the self-billed invoice exists as a draft on the
 * creator's connected account, so it can be reviewed in the Stripe dashboard
 * before `pnpm script:finalize-self-billed <payoutId>` finalizes it.
 *
 * Refuses to run when the payout already has a transfer, when the transfer is
 * already linked to another payout, when it was sent to a different connected
 * account, or when it has been reversed. A self-billed invoice failure after
 * the link is recorded as `selfBillingStatus = "failed"` so the admin UI's
 * retry button picks it up; the link itself is kept.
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

  const payout = await getPayoutForRelease(payoutId);
  if (!payout) {
    throw new Error(`No Payout row found for id=${payoutId}`);
  }
  if (payout.stripeTransferId) {
    throw new Error(
      `Payout ${payoutId} is already linked to transfer ${payout.stripeTransferId}`,
    );
  }
  const lineItem = payout.lineItem;
  const stripeAccountId = lineItem?.creator?.stripeAccountId;
  if (!lineItem || !stripeAccountId) {
    throw new Error(`Payout ${payoutId} creator has no Stripe account`);
  }

  const alreadyLinked = await getPayoutByTransferId(transferId);
  if (alreadyLinked) {
    throw new Error(
      `Transfer ${transferId} is already linked to payout ${alreadyLinked.id}`,
    );
  }

  const transfer = await stripe.transfers.retrieve(transferId, {
    expand: ["destination_payment"],
  });
  const destination =
    typeof transfer.destination === "string"
      ? transfer.destination
      : transfer.destination?.id;
  if (destination !== stripeAccountId) {
    throw new Error(
      `Transfer ${transferId} went to ${destination}, but the payout's creator is ${stripeAccountId}`,
    );
  }
  if (transfer.reversed || transfer.amount_reversed > 0) {
    throw new Error(`Transfer ${transferId} has been reversed`);
  }
  const taggedPayoutId = transfer.metadata.payout_id;
  if (taggedPayoutId && taggedPayoutId !== payoutId) {
    throw new Error(
      `Transfer ${transferId} is tagged with payout ${taggedPayoutId}, not ${payoutId}`,
    );
  }

  const settlement = await readCreatorSettlement({ transfer, stripeAccountId });

  logger.info(
    {
      payoutId,
      campaignId: payout.campaignId,
      transferId,
      dryRun,
      transfer: extractStripeTransferFields(transfer),
      lineItem: {
        amount: lineItem.amount,
        currency: payout.currency ?? payout.campaign.currency,
      },
      creatorSettlement: settlement,
      vatTreatment: nlVat ? "nl_vat_inclusive" : "derived",
      draft,
    },
    dryRun
      ? "[dry-run] Would link transfer to payout"
      : "Linking transfer to payout",
  );

  if (dryRun) {
    logger.info({ payoutId }, "[dry-run] No changes written");
    return;
  }

  await updatePayoutTransfer(
    payoutId,
    transfer.id,
    extractStripeTransferFields(transfer),
    {
      creatorCurrency: settlement.creatorCurrency,
      creatorCurrencyAmount: settlement.creatorAmountCents,
    },
  );

  await tagTransferWithPayout({
    transferId: transfer.id,
    campaignId: payout.campaignId,
    payoutId,
  });

  const issuance = {
    payoutId,
    vatTreatment: nlVat ? "nl_vat_inclusive" : undefined,
  } as const;
  try {
    const issued = draft
      ? await draftForPayout(issuance)
      : await issueForPayout(issuance);
    logger.info(
      { payoutId, stripeInvoiceId: issued.stripeInvoiceId },
      draft
        ? "Self-billed invoice drafted; review it on the connected account, then run pnpm script:finalize-self-billed <payoutId>"
        : "Self-billed invoice issued",
    );
  } catch (error) {
    await setPayoutSelfBillingStatus(payoutId, "failed");
    logger.error(
      { error, payoutId, transferId },
      "Self-billed invoice issuance failed; transfer link kept, retry from the admin UI",
    );
  }

  await reconcileCampaign(payout.campaignId);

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
