import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

// ── Stripe Invoice helpers ──────────────────────────────────

export async function createStripeInvoice({
  stripeCustomerId,
  amountCents,
  description,
  dueDate,
  draftOnly,
  metadata,
  idempotencyKey,
}: {
  stripeCustomerId: string;
  amountCents: number;
  description: string;
  dueDate?: Date;
  draftOnly?: boolean;
  metadata?: Record<string, string>;
  idempotencyKey?: string;
}) {
  const reqOpts = (suffix?: string) =>
    idempotencyKey
      ? { idempotencyKey: suffix ? `${idempotencyKey}-${suffix}` : idempotencyKey }
      : undefined;

  const invoice = await stripe.invoices.create(
    {
      customer: stripeCustomerId,
      currency: "eur",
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
      currency: "eur",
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
