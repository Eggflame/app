import type Stripe from "stripe";
import type { Cents } from "@/lib/money";
import { stripe } from "@/lib/stripe";

export async function createBuyerInvoiceItem({
  stripeAccountId,
  customerId,
  invoiceId,
  lineItem,
  taxRateId,
  idempotencyKey,
}: {
  stripeAccountId: string;
  customerId: string;
  invoiceId: string;
  lineItem: { description: string; amountCents: Cents; currency: string };
  taxRateId?: string;
  idempotencyKey: string;
}): Promise<void> {
  await stripe.invoiceItems.create(
    {
      customer: customerId,
      invoice: invoiceId,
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
  amountTaxDisplay,
  metadata,
  idempotencyKey,
}: {
  stripeAccountId: string;
  customerId: string;
  currency: string;
  footer: string;
  amountTaxDisplay?: Stripe.InvoiceCreateParams.Rendering.AmountTaxDisplay;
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
      // The item is attached to this draft by id. Excluding pending items
      // keeps a second payout's floating item from landing on this invoice.
      pending_invoice_items_behavior: "exclude",
      footer,
      ...(amountTaxDisplay && {
        rendering: { amount_tax_display: amountTaxDisplay },
      }),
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
