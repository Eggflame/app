// See docs/domain/self-billed-invoices.md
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
