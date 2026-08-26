import "dotenv/config";
import { getInvoiceByStripeId } from "@/features/invoices/db";
import {
  extractStripeInvoiceFields,
  getStripeInvoice,
} from "@/features/invoices/stripe";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/**
 * Repoints an existing brand Invoice row from a voided Stripe invoice to its
 * replacement, refreshing the denormalized stripeInvoice* fields from Stripe.
 *
 * Use when an invoice was voided and recreated by hand in the Stripe dashboard:
 * the DB still keys on the dead invoice id, so `invoice.paid` webhooks for the
 * new invoice won't match (reconcileCampaign never fires) until we repoint.
 *
 * Run with:
 *   pnpm tsx src/scripts/resync-invoice.ts <oldStripeInvoiceId> <newStripeInvoiceId>
 *
 * Passing the same id twice just refreshes a row in place from Stripe, with no
 * repointing. That is the immediate unstick for a row that drifted (a webhook
 * was missed or unsubscribed): the app's `stripeInvoiceStatus` no longer
 * matches Stripe's. Opening the invoice in the admin detail page does the same
 * refresh on load, so the script is only needed outside that page (e.g. a
 * batch fix across several invoices).
 *
 * Pass --dry-run to print the current row, the incoming Stripe values, and the
 * exact diff without writing anything.
 */

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const [oldId, newId] = args.filter((a) => !a.startsWith("--"));
  if (!oldId || !newId) {
    throw new Error(
      "Usage: pnpm tsx src/scripts/resync-invoice.ts <oldStripeInvoiceId> <newStripeInvoiceId> [--dry-run]",
    );
  }

  const row = await getInvoiceByStripeId(oldId);
  if (!row) {
    throw new Error(`No Invoice row found for stripeInvoiceId=${oldId}`);
  }

  const newInvoice = await getStripeInvoice(newId);
  if (newInvoice.status === "void") {
    throw new Error(
      `New invoice ${newId} is voided — refusing to sync a dead invoice`,
    );
  }

  // Repoint the unique stripeInvoiceId and refresh denormalized fields in one
  // write. updateInvoiceStripeFields only touches the mirror fields, so set the
  // id here directly. currency (the snapshot of the campaign currency) is left
  // as-is; stripeInvoiceCurrency mirrors what Stripe returns.
  const data = {
    stripeInvoiceId: newInvoice.id,
    ...extractStripeInvoiceFields(newInvoice),
  };

  const before = {
    stripeInvoiceId: row.stripeInvoiceId,
    stripeInvoiceStatus: row.stripeInvoiceStatus,
    stripeInvoiceAmountDue: row.stripeInvoiceAmountDue,
    stripeInvoiceAmountPaid: row.stripeInvoiceAmountPaid,
    stripeInvoiceCurrency: row.stripeInvoiceCurrency,
    stripeInvoicePaidAt: row.stripeInvoicePaidAt,
    stripeInvoiceDueDate: row.stripeInvoiceDueDate,
    stripeInvoiceHostedUrl: row.stripeInvoiceHostedUrl,
    stripeInvoicePdf: row.stripeInvoicePdf,
    stripeInvoiceDescription: row.stripeInvoiceDescription,
  };

  logger.info(
    {
      invoiceId: row.id,
      campaignId: row.campaignId,
      brandId: row.brandId,
      dryRun,
      before,
      after: data,
    },
    dryRun
      ? "[dry-run] Would repoint Invoice row to new Stripe invoice"
      : "Repointing Invoice row to new Stripe invoice",
  );

  if (dryRun) {
    logger.info({ invoiceId: row.id }, "[dry-run] No changes written");
    return;
  }

  await db.invoice.update({ where: { id: row.id }, data });

  logger.info({ invoiceId: row.id }, "Invoice row resynced");
}

main()
  .catch((error) => {
    logger.error({ error }, "Invoice resync failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
