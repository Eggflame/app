// See docs/domain/self-billed-invoices.md
import type Stripe from "stripe";
import { db } from "@/lib/prisma";

export function findSelfBilledInvoiceByPayoutId(payoutId: string) {
  return db.selfBilledInvoice.findUnique({ where: { payoutId } });
}

export type SelfBilledInvoiceStripeFields = {
  stripeInvoiceNumber: string | null;
  stripeInvoiceStatus: string | null;
  stripeInvoiceAmount: number | null;
  stripeInvoiceCurrency: string | null;
  stripeInvoiceHostedUrl: string | null;
  stripeInvoicePdf: string | null;
  stripeInvoicePaidAt: Date | null;
  stripeInvoiceTax: number | null;
};

/** Sums the finalized invoice's total taxes. Null while the invoice has none listed (drafts). */
export function sumInvoiceTax(
  invoice: Pick<Stripe.Invoice, "total_taxes">,
): number | null {
  if (!invoice.total_taxes || invoice.total_taxes.length === 0) return null;
  return invoice.total_taxes.reduce((sum, tax) => sum + tax.amount, 0);
}

export type CreateSelfBilledInvoiceInput = SelfBilledInvoiceStripeFields & {
  stripeInvoiceId: string;
  stripeAccountId: string;
  payoutId: string;
  campaignId: string;
  creatorId: string;
};

export function createSelfBilledInvoice(data: CreateSelfBilledInvoiceInput) {
  return db.selfBilledInvoice.create({ data });
}

export function updateSelfBilledInvoice(
  id: string,
  data: SelfBilledInvoiceStripeFields,
) {
  return db.selfBilledInvoice.update({ where: { id }, data });
}
