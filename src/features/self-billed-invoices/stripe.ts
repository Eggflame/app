import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";

export const NL_VAT_TAX_RATE_ROLE = "nl_vat";

export async function listActiveInclusiveTaxRates({
  stripeAccountId,
}: {
  stripeAccountId: string;
}): Promise<Stripe.TaxRate[]> {
  const page = await stripe.taxRates.list(
    { active: true, inclusive: true, limit: 100 },
    { stripeAccount: stripeAccountId },
  );
  return page.data;
}

export async function createInclusiveNlVatTaxRate({
  stripeAccountId,
  idempotencyKey,
}: {
  stripeAccountId: string;
  idempotencyKey: string;
}): Promise<Stripe.TaxRate> {
  return await stripe.taxRates.create(
    {
      display_name: "BTW",
      percentage: 21,
      inclusive: true,
      country: "NL",
      tax_type: "vat",
      metadata: { role: NL_VAT_TAX_RATE_ROLE },
    },
    { stripeAccount: stripeAccountId, idempotencyKey },
  );
}

export async function createBuyerInvoiceItem({
  stripeAccountId,
  customerId,
  lineItem,
  taxRateId,
  idempotencyKey,
}: {
  stripeAccountId: string;
  customerId: string;
  lineItem: { description: string; amountCents: number; currency: string };
  taxRateId?: string;
  idempotencyKey: string;
}): Promise<void> {
  await stripe.invoiceItems.create(
    {
      customer: customerId,
      currency: lineItem.currency.toLowerCase(),
      amount: lineItem.amountCents,
      description: lineItem.description,
      ...(taxRateId && { tax_rates: [taxRateId] }),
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
