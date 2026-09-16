import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

const NL_VAT_TAX_RATE_ROLE = "nl_vat";

/**
 * Finds or creates the 21% Dutch VAT tax rate on a connected account.
 * Inclusive and exclusive are separate Stripe objects, told apart by the
 * `inclusive` flag; both carry `metadata.role = "nl_vat"` so we never match
 * a rate the creator made themselves in their dashboard.
 */
export async function ensureNlVatTaxRate({
  stripeAccountId,
  inclusive,
}: {
  stripeAccountId: string;
  inclusive: boolean;
}): Promise<string> {
  const existing = await stripe.taxRates.list(
    { active: true, inclusive, limit: 100 },
    { stripeAccount: stripeAccountId },
  );
  const match = existing.data.find(
    (rate) => rate.metadata?.role === NL_VAT_TAX_RATE_ROLE,
  );
  if (match) return match.id;

  const created = await stripe.taxRates.create(
    {
      display_name: "BTW",
      percentage: 21,
      inclusive,
      country: "NL",
      tax_type: "vat",
      metadata: { role: NL_VAT_TAX_RATE_ROLE },
    },
    {
      stripeAccount: stripeAccountId,
      idempotencyKey: stripeIdempotencyKey("tax-rate", stripeAccountId, {
        step: inclusive ? "nl-vat-inclusive" : "nl-vat-exclusive",
      }),
    },
  );
  return created.id;
}

export async function createBuyerInvoiceItem({
  stripeAccountId,
  customerId,
  amountCents,
  currency,
  description,
  taxRateIds,
  idempotencyKey,
}: {
  stripeAccountId: string;
  customerId: string;
  amountCents: number;
  currency: string;
  description: string;
  taxRateIds?: string[];
  idempotencyKey: string;
}): Promise<void> {
  await stripe.invoiceItems.create(
    {
      customer: customerId,
      currency,
      amount: amountCents,
      description,
      ...(taxRateIds?.length && { tax_rates: taxRateIds }),
    },
    {
      stripeAccount: stripeAccountId,
      idempotencyKey,
    },
  );
}

export async function createDraftSelfBilledInvoice({
  stripeAccountId,
  customerId,
  currency,
  footer,
  metadata,
  idempotencyKey,
}: {
  stripeAccountId: string;
  customerId: string;
  currency: string;
  footer: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}): Promise<Stripe.Invoice> {
  // `on_behalf_of` is intentionally omitted: the Stripe-Account header already
  // identifies the connected account as issuer (re-confirmed by `issuer: { type: "self" }`).
  // Setting `on_behalf_of` to the same account makes Stripe reject the request with
  // "The 'on_behalf_of' param cannot be set to your own account."
  return await stripe.invoices.create(
    {
      customer: customerId,
      currency,
      collection_method: "send_invoice",
      days_until_due: 30,
      auto_advance: false,
      // In recent API versions the default is `exclude` for standalone
      // (non-subscription) invoices. Without this flag, our pre-created
      // invoice items are never pulled in and the invoice finalizes at
      // €0 (then auto-marks `paid` because of the zero amount).
      pending_invoice_items_behavior: "include",
      footer,
      issuer: { type: "self" },
      metadata,
    },
    {
      stripeAccount: stripeAccountId,
      idempotencyKey,
    },
  );
}

export async function finalizeSelfBilledInvoice({
  stripeAccountId,
  invoiceId,
  idempotencyKey,
}: {
  stripeAccountId: string;
  invoiceId: string;
  idempotencyKey: string;
}): Promise<Stripe.Invoice> {
  return await stripe.invoices.finalizeInvoice(
    invoiceId,
    {},
    {
      stripeAccount: stripeAccountId,
      idempotencyKey,
    },
  );
}

export async function paySelfBilledInvoiceOutOfBand({
  stripeAccountId,
  invoiceId,
  idempotencyKey,
}: {
  stripeAccountId: string;
  invoiceId: string;
  idempotencyKey: string;
}): Promise<Stripe.Invoice> {
  return await stripe.invoices.pay(
    invoiceId,
    { paid_out_of_band: true },
    {
      stripeAccount: stripeAccountId,
      idempotencyKey,
    },
  );
}
