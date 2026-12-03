import { contractMetadata, stripe, track } from "./context";

export type DraftInvoiceItem = {
  amount: number;
  description: string;
  taxRates?: string[];
};

export type CreateDraftInvoiceOptions = {
  customer: string;
  items?: DraftInvoiceItem[];
  currency?: string;
  autoAdvance?: boolean;
};

export const DEFAULT_CURRENCY = "eur";

export function trackInvoice(invoiceId: string) {
  track("invoice", invoiceId, async () => {
    const invoice = await stripe.invoices.retrieve(invoiceId);
    if (invoice.status === "draft") {
      await stripe.invoices.del(invoiceId);
    } else if (invoice.status === "open") {
      await stripe.invoices.voidInvoice(invoiceId);
    }
  });
}

export async function createDraftInvoice(options: CreateDraftInvoiceOptions) {
  const currency = options.currency ?? DEFAULT_CURRENCY;
  const invoice = await stripe.invoices.create({
    customer: options.customer,
    currency,
    collection_method: "charge_automatically",
    auto_advance: options.autoAdvance ?? false,
    pending_invoice_items_behavior: "exclude",
    metadata: contractMetadata,
  });
  trackInvoice(invoice.id);

  for (const item of options.items ?? []) {
    await stripe.invoiceItems.create({
      customer: options.customer,
      invoice: invoice.id,
      currency,
      amount: item.amount,
      description: item.description,
      tax_rates: item.taxRates,
      metadata: contractMetadata,
    });
  }

  console.info(`invoice ${invoice.id} (${currency})`);
  return stripe.invoices.retrieve(invoice.id);
}

export async function finalizeAndPay(invoiceId: string, customerId: string) {
  const method = await stripe.paymentMethods.attach("pm_card_visa", {
    customer: customerId,
  });
  await stripe.invoices.finalizeInvoice(invoiceId, { auto_advance: false });
  const paid = await stripe.invoices.pay(invoiceId, {
    payment_method: method.id,
  });
  console.info(`invoice ${paid.id} status ${paid.status}`);
  return paid;
}

export async function chargeOfInvoice(invoiceId: string) {
  const payments = await stripe.invoicePayments.list({
    invoice: invoiceId,
    expand: ["data.payment.payment_intent"],
  });
  const payment = payments.data[0]?.payment;
  const intent = payment?.payment_intent;
  if (!intent || typeof intent === "string") {
    throw new Error(`Invoice ${invoiceId} has no expanded payment intent.`);
  }
  const chargeId =
    typeof intent.latest_charge === "string"
      ? intent.latest_charge
      : intent.latest_charge?.id;
  if (!chargeId) {
    throw new Error(`Invoice ${invoiceId} has no charge.`);
  }
  return stripe.charges.retrieve(chargeId, {
    expand: ["balance_transaction"],
  });
}
