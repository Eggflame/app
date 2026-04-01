import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

// ── Stripe Invoice helpers ──────────────────────────────────

export async function createStripeInvoice({
  stripeCustomerId,
  amountCents,
  description,
  dueDate,
  draftOnly,
}: {
  stripeCustomerId: string;
  amountCents: number;
  description: string;
  dueDate?: Date;
  draftOnly?: boolean;
}) {
  const invoice = await stripe.invoices.create({
    customer: stripeCustomerId,
    currency: "eur",
    collection_method: "send_invoice",
    due_date: dueDate
      ? Math.floor(dueDate.getTime() / 1000)
      : Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days default
    auto_advance: true,
  });

  await stripe.invoiceItems.create({
    customer: stripeCustomerId,
    invoice: invoice.id,
    amount: amountCents,
    currency: "eur",
    description,
  });

  if (draftOnly) {
    return invoice;
  }

  const finalized = await stripe.invoices.finalizeInvoice(invoice.id);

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

// ── Stripe Transfer helpers ─────────────────────────────────

export async function createStripeTransfer({
  amountCents,
  stripeAccountId,
  invoiceId,
}: {
  amountCents: number;
  stripeAccountId: string;
  invoiceId: string;
}) {
  return await stripe.transfers.create({
    amount: amountCents,
    currency: "eur",
    destination: stripeAccountId,
    metadata: {
      invoiceId,
    },
  });
}

export async function getStripeTransfer(stripeTransferId: string) {
  try {
    return await stripe.transfers.retrieve(stripeTransferId);
  } catch (error) {
    logger.error(
      { error, stripeTransferId },
      "Failed to retrieve Stripe transfer",
    );
    throw new Error("Failed to retrieve transfer from Stripe");
  }
}
