import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

// ── Stripe Invoice helpers ──────────────────────────────────

export async function createStripeInvoice({
  stripeCustomerId,
  amountCents,
  currency,
  description,
  dueDate,
  draftOnly,
  metadata,
  idempotencyKey,
}: {
  stripeCustomerId: string;
  amountCents: number;
  /** ISO 4217 currency code (case-insensitive); lowercased before sending to Stripe */
  currency: string;
  description: string;
  dueDate?: Date;
  draftOnly?: boolean;
  metadata?: Record<string, string>;
  idempotencyKey?: string;
}) {
  const stripeCurrency = currency.toLowerCase();
  const reqOpts = (suffix?: string) =>
    idempotencyKey
      ? {
          idempotencyKey: suffix
            ? `${idempotencyKey}-${suffix}`
            : idempotencyKey,
        }
      : undefined;

  const invoice = await stripe.invoices.create(
    {
      customer: stripeCustomerId,
      currency: stripeCurrency,
      collection_method: "send_invoice",
      due_date: dueDate
        ? Math.floor(dueDate.getTime() / 1000)
        : Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days default
      auto_advance: true,
      ...(metadata && { metadata }),
    },
    reqOpts(),
  );

  await stripe.invoiceItems.create(
    {
      customer: stripeCustomerId,
      invoice: invoice.id,
      amount: amountCents,
      currency: stripeCurrency,
      description,
    },
    reqOpts("item"),
  );

  if (draftOnly) {
    return invoice;
  }

  const finalized = await stripe.invoices.finalizeInvoice(
    invoice.id,
    {},
    reqOpts("finalize"),
  );
  await stripe.invoices.sendInvoice(finalized.id, {}, reqOpts("send"));

  return finalized;
}

export async function getStripeInvoice(stripeInvoiceId: string) {
  try {
    return await stripe.invoices.retrieve(stripeInvoiceId);
  } catch (error) {
    logger.error(
      { error, stripeInvoiceId },
      "Failed to retrieve Stripe invoice",
    );
    throw new Error("Failed to retrieve invoice from Stripe");
  }
}

/** Extract denormalized fields from a Stripe invoice object */
export function extractStripeInvoiceFields(inv: Stripe.Invoice) {
  const lines = inv.lines?.data;
  const description =
    lines && lines.length > 0 ? (lines[0].description ?? null) : null;

  return {
    stripeInvoiceStatus: inv.status ?? null,
    stripeInvoiceAmountDue: inv.amount_due,
    stripeInvoiceAmountPaid: inv.amount_paid,
    stripeInvoiceCurrency: inv.currency,
    stripeInvoicePaidAt: inv.status_transitions?.paid_at
      ? new Date(inv.status_transitions.paid_at * 1000)
      : null,
    stripeInvoiceDueDate: inv.due_date ? new Date(inv.due_date * 1000) : null,
    stripeInvoiceHostedUrl: inv.hosted_invoice_url ?? null,
    stripeInvoicePdf: inv.invoice_pdf ?? null,
    stripeInvoiceDescription: description,
  };
}
