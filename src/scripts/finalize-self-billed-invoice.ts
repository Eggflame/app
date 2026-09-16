import "dotenv/config";
import { findSelfBilledInvoiceByPayoutId } from "@/features/self-billed-invoices/db";
import { finalizeForPayout } from "@/features/self-billed-invoices/issue-for-payout";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/**
 * Finalizes a self-billed invoice that `link-transfer --draft` left as a
 * draft on the creator's connected account: finalizes it, marks it paid out
 * of band, flips the payout to `selfBillingStatus = "issued"` and tags the
 * transfer with the invoice id.
 *
 * Run with:
 *   pnpm tsx src/scripts/finalize-self-billed-invoice.ts <payoutId> [--dry-run]
 *
 * Refuses to run when the payout has no self-billed invoice row or when the
 * invoice is no longer a draft.
 */

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const [payoutId] = args.filter((a) => !a.startsWith("--"));
  if (!payoutId) {
    throw new Error(
      "Usage: pnpm tsx src/scripts/finalize-self-billed-invoice.ts <payoutId> [--dry-run]",
    );
  }

  const draft = await findSelfBilledInvoiceByPayoutId(payoutId);
  if (!draft) {
    throw new Error(`Payout ${payoutId} has no self-billed invoice draft`);
  }
  if (draft.stripeInvoiceStatus !== "draft") {
    throw new Error(
      `Self-billed invoice ${draft.stripeInvoiceId} for payout ${payoutId} is ${draft.stripeInvoiceStatus}, not a draft`,
    );
  }

  logger.info(
    {
      payoutId,
      stripeInvoiceId: draft.stripeInvoiceId,
      stripeAccountId: draft.stripeAccountId,
      amount: draft.stripeInvoiceAmount,
      currency: draft.stripeInvoiceCurrency,
      dryRun,
    },
    dryRun
      ? "[dry-run] Would finalize self-billed invoice draft"
      : "Finalizing self-billed invoice draft",
  );

  if (dryRun) {
    logger.info({ payoutId }, "[dry-run] No changes written");
    return;
  }

  const issued = await finalizeForPayout({ payoutId });
  const invoice = await findSelfBilledInvoiceByPayoutId(payoutId);

  logger.info(
    {
      payoutId,
      stripeInvoiceId: issued.stripeInvoiceId,
      transferId: issued.transferId,
      number: invoice?.stripeInvoiceNumber,
      status: invoice?.stripeInvoiceStatus,
      hostedUrl: invoice?.stripeInvoiceHostedUrl,
    },
    "Self-billed invoice issued",
  );
}

main()
  .catch((error) => {
    logger.error({ error }, "Self-billed invoice finalization failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
