import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe, stripeEpochToDate } from "@/lib/stripe";

export async function createStripeInvoice({
  stripeCustomerId,
  amountCents,
  currency,
  description,
  dueDate,
  draftOnly,
  reference,
  idempotencyKey,
}: {
  stripeCustomerId: string;
  amountCents: number;
  /** ISO 4217 currency code (case-insensitive); lowercased before sending to Stripe */
  currency: string;
  description: string;
  dueDate?: Date;
  draftOnly?: boolean;
  /** Purchase order / reference shown on the invoice as a visible custom field */
  reference?: string | null;
  idempotencyKey?: string;
}) {
  const stripeCurrency = currency.toLowerCase();
  const trimmedReference = reference?.trim();
  const customFields: Stripe.InvoiceCreateParams.CustomField[] | undefined =
    trimmedReference
      ? [{ name: "Reference Number", value: trimmedReference.slice(0, 140) }]
      : undefined;
  const reqOpts = (suffix?: string) =>
    idempotencyKey
      ? {
          idempotencyKey: suffix
            ? `${idempotencyKey}-${suffix}`
            : idempotencyKey,
        }
      : undefined;
  const effectiveDueDate =
    dueDate ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const invoice = await stripe.invoices.create(
    {
      customer: stripeCustomerId,
      currency: stripeCurrency,
      collection_method: "send_invoice",
      due_date: Math.floor(effectiveDueDate.getTime() / 1000),
      // Keep Stripe from auto-finalizing/sending the draft on its own. We drive
      // finalize + send explicitly below (and via finalizeAndSendStripeInvoice),
      // so a draftOnly invoice must stay a draft until an admin acts on it.
      auto_advance: false,
      ...(customFields && { custom_fields: customFields }),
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

  return await finalizeAndSendStripeInvoice(
    invoice.id,
    effectiveDueDate,
    idempotencyKey,
  );
}

export async function updateStripeDraftInvoice({
  stripeInvoiceId,
  description,
  dueDate,
}: {
  stripeInvoiceId: string;
  description: string;
  dueDate: Date;
}) {
  const invoice = await stripe.invoices.retrieve(stripeInvoiceId);

  await stripe.invoices.update(stripeInvoiceId, {
    due_date: Math.floor(dueDate.getTime() / 1000),
  });

  const lineId = invoice.lines?.data?.[0]?.id;
  if (lineId) {
    await stripe.invoices.updateLineItem(stripeInvoiceId, lineId, {
      description,
    });
  }

  return await stripe.invoices.retrieve(stripeInvoiceId);
}

export async function finalizeAndSendStripeInvoice(
  stripeInvoiceId: string,
  dueDate: Date,
  idempotencyKey?: string,
) {
  const reqOpts = (suffix: string) =>
    idempotencyKey
      ? { idempotencyKey: `${idempotencyKey}-${suffix}` }
      : undefined;

  await stripe.invoices.update(
    stripeInvoiceId,
    { due_date: Math.floor(dueDate.getTime() / 1000) },
    reqOpts("due-date"),
  );

  const finalized = await stripe.invoices.finalizeInvoice(
    stripeInvoiceId,
    {},
    reqOpts("finalize"),
  );
  await stripe.invoices.sendInvoice(finalized.id, {}, reqOpts("send"));
  return await stripe.invoices.retrieve(finalized.id);
}

export async function voidStripeInvoice(
  stripeInvoiceId: string,
  idempotencyKey?: string,
) {
  return await stripe.invoices.voidInvoice(
    stripeInvoiceId,
    {},
    idempotencyKey ? { idempotencyKey } : undefined,
  );
}

export async function deleteStripeInvoice(stripeInvoiceId: string) {
  await stripe.invoices.del(stripeInvoiceId);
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

export function extractStripeInvoiceFields(inv: Stripe.Invoice) {
  const lines = inv.lines?.data;
  const description =
    lines && lines.length > 0 ? (lines[0].description ?? null) : null;

  return {
    stripeInvoiceNumber: inv.number ?? null,
    stripeInvoiceStatus: inv.status ?? null,
    stripeInvoiceAmountDue: inv.amount_due,
    stripeInvoiceAmountPaid: inv.amount_paid,
    stripeInvoiceCurrency: inv.currency,
    stripeInvoicePaidAt: stripeEpochToDate(inv.status_transitions?.paid_at),
    stripeInvoiceDueDate: stripeEpochToDate(inv.due_date),
    stripeInvoiceHostedUrl: inv.hosted_invoice_url ?? null,
    stripeInvoicePdf: inv.invoice_pdf ?? null,
    stripeInvoiceDescription: description,
  };
}
