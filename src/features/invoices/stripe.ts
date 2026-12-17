import type Stripe from "stripe";
import { isStripeError } from "@/lib/action-errors";
import { logger } from "@/lib/logger";
import { asCents, type Cents } from "@/lib/money";
import { stripe, stripeEpochToDate, stripeInvoiceTaxCents } from "@/lib/stripe";

export type StripeDraftInvoiceSpec = {
  stripeCustomerId: string;
  /** ISO 4217 currency code (case-insensitive); lowercased before sending to Stripe */
  currency: string;
  description: string;
  amountCents: Cents;
  /** Purchase order / reference shown on the invoice as a visible custom field */
  reference: string | null;
  /** Stripe insists on a due date for `send_invoice` drafts; finalization overwrites it. */
  daysUntilDue: number;
  taxRateId?: string;
  footer?: string;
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
 * campaign's current total. Left as a draft so it can be synced repeatedly
 * as the campaign changes before it is ever finalized. The placeholder
 * `days_until_due` only satisfies Stripe's validation for `send_invoice`;
 * `finalizeAndSendStripeInvoice` sets the real due date.
 *
 * Deliberately carries no idempotency keys, unlike the rest of this module.
 * Stripe replays a keyed create's original response for 24h, but a draft can
 * legitimately be deleted and recreated within that window (brand switch,
 * dashboard deletion via the invoice.deleted webhook), which would hand back
 * a dead invoice id and block saves for a day. A duplicate draft from a
 * partial failure is a harmless unbilled orphan; a replayed dead id is not.
 *
 * The one exception is the replacement invoice, which passes an
 * `idempotencyKey`: it is created and finalized in a single request, so a
 * retry must reuse the same Stripe invoice and invoice item, never bill twice.
 */
export async function createStripeDraftInvoice(
  spec: StripeDraftInvoiceSpec,
  idempotencyKey?: string,
): Promise<Stripe.Invoice> {
  const currency = spec.currency.toLowerCase();
  const customFields = customFieldsForReference(spec.reference);
  const params: Stripe.InvoiceCreateParams = {
    customer: spec.stripeCustomerId,
    currency,
    collection_method: "send_invoice",
    days_until_due: spec.daysUntilDue,
    auto_advance: false,
    pending_invoice_items_behavior: "exclude",
    ...(customFields && { custom_fields: customFields }),
    ...(spec.taxRateId && { default_tax_rates: [spec.taxRateId] }),
    ...(spec.footer && { footer: spec.footer }),
  };
  const itemParams = (invoiceId: string): Stripe.InvoiceItemCreateParams => ({
    customer: spec.stripeCustomerId,
    invoice: invoiceId,
    amount: spec.amountCents,
    currency,
    description: spec.description,
  });

  const invoice = idempotencyKey
    ? await stripe.invoices.create(params, {
        idempotencyKey: `${idempotencyKey}-create`,
      })
    : // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: a replayed key would hand back a draft deleted since, see #1065
      await stripe.invoices.create(params);

  if (idempotencyKey) {
    await stripe.invoiceItems.create(itemParams(invoice.id), {
      idempotencyKey: `${idempotencyKey}-item`,
    });
  } else {
    // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: a replayed key would hand back an item of a draft deleted since, see #1065
    await stripe.invoiceItems.create(itemParams(invoice.id));
  }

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
    // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: runs only after a read found no item, the save and activation claims keep two syncs of one draft apart, and a key would refuse a later save with another amount, see #1065
    await stripe.invoiceItems.create({
      customer: spec.stripeCustomerId,
      invoice: stripeInvoiceId,
      amount: spec.amountCents,
      currency,
      description: spec.description,
    });
  } else {
    // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: sets absolute values, so a repeat converges, see #1065
    await stripe.invoiceItems.update(firstItemId, {
      amount: spec.amountCents,
      description: spec.description,
    });
    for (const extraItemId of extraItemIds) {
      await stripe.invoiceItems.del(extraItemId);
    }
  }

  const customFields = customFieldsForReference(spec.reference);
  // biome-ignore lint/plugin/stripe-write-needs-idempotency-key: sets absolute values, so a repeat converges, see #1065
  return await stripe.invoices.update(stripeInvoiceId, {
    custom_fields: customFields ?? "",
    default_tax_rates: spec.taxRateId ? [spec.taxRateId] : "",
    footer: spec.footer ?? "",
    auto_advance: false,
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

export async function finalizeAndSendStripeInvoice(
  stripeInvoiceId: string,
  dueDate: Date,
  idempotencyKey: string,
) {
  await stripe.invoices.update(
    stripeInvoiceId,
    { due_date: Math.floor(dueDate.getTime() / 1000) },
    { idempotencyKey: `${idempotencyKey}-due-date` },
  );

  const finalized = await stripe.invoices.finalizeInvoice(
    stripeInvoiceId,
    { auto_advance: true },
    { idempotencyKey: `${idempotencyKey}-finalize` },
  );
  await stripe.invoices.sendInvoice(
    finalized.id,
    {},
    { idempotencyKey: `${idempotencyKey}-send` },
  );
  return await stripe.invoices.retrieve(finalized.id);
}

export async function voidStripeInvoice(
  stripeInvoiceId: string,
  idempotencyKey: string,
) {
  return await stripe.invoices.voidInvoice(
    stripeInvoiceId,
    {},
    { idempotencyKey },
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
    stripeInvoiceAmountDue: asCents(inv.amount_due),
    stripeInvoiceAmountPaid: asCents(inv.amount_paid),
    stripeInvoiceCurrency: inv.currency,
    stripeInvoicePaidAt: stripeEpochToDate(inv.status_transitions?.paid_at),
    stripeInvoiceVoidedAt: stripeEpochToDate(inv.status_transitions?.voided_at),
    stripeInvoiceDueDate: stripeEpochToDate(inv.due_date),
    stripeInvoiceFinalizedAt: stripeEpochToDate(
      inv.status_transitions?.finalized_at,
    ),
    stripeInvoiceHostedUrl: inv.hosted_invoice_url ?? null,
    stripeInvoicePdf: inv.invoice_pdf ?? null,
    stripeInvoiceDescription: description,
    stripeInvoiceTax: stripeInvoiceTaxCents(inv),
  };
}
