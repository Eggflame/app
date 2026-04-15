/**
 * Backfill script: Populate denormalized Stripe fields on existing Invoice records.
 *
 * Idempotent — skips invoices that already have stripeInvoiceStatus populated.
 *
 * Usage: pnpm tsx src/scripts/backfill-invoice-stripe-fields.ts
 */

import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

async function backfillInvoiceStripeFields() {
  const invoices = await db.invoice.findMany({
    where: { stripeInvoiceStatus: undefined },
    select: { id: true, stripeInvoiceId: true },
  });

  logger.info(
    { count: invoices.length },
    "Backfilling Stripe fields for invoices",
  );

  let updated = 0;
  let failed = 0;

  for (const invoice of invoices) {
    try {
      const stripeInvoice = await stripe.invoices.retrieve(
        invoice.stripeInvoiceId,
      );

      const lines = stripeInvoice.lines?.data;
      const description =
        lines && lines.length > 0 ? (lines[0].description ?? null) : null;

      await db.invoice.update({
        where: { id: invoice.id },
        data: {
          stripeInvoiceStatus: stripeInvoice.status ?? null,
          stripeInvoiceAmountDue: stripeInvoice.amount_due,
          stripeInvoiceAmountPaid: stripeInvoice.amount_paid,
          stripeInvoiceCurrency: stripeInvoice.currency,
          stripeInvoicePaidAt: stripeInvoice.status_transitions?.paid_at
            ? new Date(stripeInvoice.status_transitions.paid_at * 1000)
            : null,
          stripeInvoiceDueDate: stripeInvoice.due_date
            ? new Date(stripeInvoice.due_date * 1000)
            : null,
          stripeInvoiceHostedUrl: stripeInvoice.hosted_invoice_url ?? null,
          stripeInvoicePdf: stripeInvoice.invoice_pdf ?? null,
          stripeInvoiceDescription: description,
        },
      });

      updated++;
    } catch (error) {
      failed++;
      logger.error(
        {
          error,
          invoiceId: invoice.id,
          stripeInvoiceId: invoice.stripeInvoiceId,
        },
        "Failed to backfill invoice",
      );
    }
  }

  logger.info({ updated, failed, total: invoices.length }, "Backfill complete");
}

backfillInvoiceStripeFields()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error({ error }, "Backfill script failed");
    process.exit(1);
  });
