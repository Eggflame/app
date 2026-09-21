import type Stripe from "stripe";
import { isStripeError } from "@/lib/action-errors";
import { logger } from "@/lib/logger";
import { stripe, stripeEpochToDate, stripeInvoiceTaxCents } from "@/lib/stripe";

export type StripeDraftInvoiceSpec = {
  stripeCustomerId: string;
  /** ISO 4217 currency code (case-insensitive); lowercased before sending to Stripe */
  currency: string;
  description: string;
  amountCents: number;
  /** Purchase order / reference shown on the invoice as a visible custom field */
  reference: string | null;
  taxRateId?: string;
};

function customFieldsForReference(
  reference: string | null | undefined,
): Stripe.InvoiceCreateParams.CustomField[] | undefined {
  const trimmed = reference?.trim();
  return trimmed
    ? [{ name: "Reference Number", value: trimmed.slice(0, 140) }]
    : undefined;
}

/**
 * Creates a Stripe draft invoice with a single invoice item mirroring the
 * campaign's current total. Left as a draft (`auto_advance: false`,
 * `collection_method: "send_invoice"`, no `due_date`) so it can be
 * synced repeatedly as the campaign changes before it is ever finalized.
 *
 * Deliberately carries no idempotency keys, unlike the rest of this module.
 * Stripe replays a keyed create's original response for 24h, but a draft can
 * legitimately be deleted and recreated within that window (brand switch,
 * dashboard deletion via the invoice.deleted webhook), which would hand back
 * a dead invoice id and block saves for a day. A duplicate draft from a
 * partial failure is a harmless unbilled orphan; a replayed dead id is not.
 */
export async function createStripeDraftInvoice(
  spec: StripeDraftInvoiceSpec,
): Promise<Stripe.Invoice> {
  const currency = spec.currency.toLowerCase();
  const customFields = customFieldsForReference(spec.reference);

  const invoice = await stripe.invoices.create({
    customer: spec.stripeCustomerId,
    currency,
    collection_method: "send_invoice",
    auto_advance: false,
    pending_invoice_items_behavior: "exclude",
    ...(customFields && { custom_fields: customFields }),
    ...(spec.taxRateId && { default_tax_rates: [spec.taxRateId] }),
  });

  await stripe.invoiceItems.create({
    customer: spec.stripeCustomerId,
    invoice: invoice.id,
    amount: spec.amountCents,
    currency,
    description: spec.description,
  });

  return await stripe.invoices.retrieve(invoice.id);
}

/**
 * Reconciles an existing Stripe draft invoice with the campaign's current
 * spec: the invoice item is updated in place (extras deleted, one created if
 * none exist) rather than replaced wholesale, so the invoice keeps a single
 * line item across repeated saves. No idempotency keys here either - unlike
 * a create, an update is naturally idempotent (it always converges on the
 * same end state for the same spec).
 */
export async function syncStripeDraftInvoice(
  stripeInvoiceId: string,
  spec: StripeDraftInvoiceSpec,
): Promise<Stripe.Invoice> {
  const currency = spec.currency.toLowerCase();
  const invoice = await stripe.invoices.retrieve(stripeInvoiceId);
  const itemIds = (invoice.lines?.data ?? [])
    .map((line) => line.parent?.invoice_item_details?.invoice_item)
    .filter((id): id is string => typeof id === "string");
  const [firstItemId, ...extraItemIds] = itemIds;

  if (!firstItemId) {
    await stripe.invoiceItems.create({
      customer: spec.stripeCustomerId,
      invoice: stripeInvoiceId,
      amount: spec.amountCents,
      currency,
      description: spec.description,
    });
  } else {
    await stripe.invoiceItems.update(firstItemId, {
      amount: spec.amountCents,
      description: spec.description,
    });
    for (const extraItemId of extraItemIds) {
      await stripe.invoiceItems.del(extraItemId);
    }
  }

  const customFields = customFieldsForReference(spec.reference);
  return await stripe.invoices.update(stripeInvoiceId, {
    custom_fields: customFields ?? "",
    default_tax_rates: spec.taxRateId ? [spec.taxRateId] : "",
  });
}

/** Deletes a Stripe draft invoice. Tolerates one that is already gone (e.g. deleted directly in the Stripe dashboard). */
export async function deleteStripeDraftInvoice(
  stripeInvoiceId: string,
): Promise<void> {
  try {
    await stripe.invoices.del(stripeInvoiceId);
  } catch (error) {
    if (isStripeError(error) && error.code === "resource_missing") return;
    throw error;
  }
}

/** @deprecated replaced by createStripeDraftInvoice + finalizeAndSendStripeInvoice; removed in the wiring step */
export async function createStripeInvoice({
  stripeCustomerId,
  amountCents,
  currency,
  description,
  dueDate,
  reference,
  taxRateId,
  idempotencyKey,
}: {
  stripeCustomerId: string;
  amountCents: number;
  /** ISO 4217 currency code (case-insensitive); lowercased before sending to Stripe */
  currency: string;
  description: string;
  dueDate: Date;
  /** Purchase order / reference shown on the invoice as a visible custom field */
  reference?: string | null;
  taxRateId?: string;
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

  const invoice = await stripe.invoices.create(
    {
      customer: stripeCustomerId,
      currency: stripeCurrency,
      collection_method: "send_invoice",
      due_date: Math.floor(dueDate.getTime() / 1000),
      // Keep Stripe from auto-finalizing/sending on its own; we drive finalize
      // + send explicitly below via finalizeAndSendStripeInvoice.
      auto_advance: false,
      ...(customFields && { custom_fields: customFields }),
      ...(taxRateId && { default_tax_rates: [taxRateId] }),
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

  return await finalizeAndSendStripeInvoice(
    invoice.id,
    dueDate,
    idempotencyKey,
  );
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
    stripeInvoiceVoidedAt: stripeEpochToDate(inv.status_transitions?.voided_at),
    stripeInvoiceDueDate: stripeEpochToDate(inv.due_date),
    stripeInvoiceHostedUrl: inv.hosted_invoice_url ?? null,
    stripeInvoicePdf: inv.invoice_pdf ?? null,
    stripeInvoiceDescription: description,
    stripeInvoiceTax: stripeInvoiceTaxCents(inv),
  };
}
