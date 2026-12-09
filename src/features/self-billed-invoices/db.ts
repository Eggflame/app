// See docs/domain/self-billed-invoices.md
import type { Cents } from "@/lib/money";
import { db } from "@/lib/prisma";

export function findSelfBilledInvoiceByPayoutId(payoutId: string) {
  return db.selfBilledInvoice.findUnique({ where: { payoutId } });
}

export type SelfBilledInvoiceStripeFields = {
  stripeInvoiceNumber: string | null;
  stripeInvoiceStatus: string | null;
  stripeInvoiceAmount: Cents | null;
  stripeInvoiceCurrency: string | null;
  stripeInvoiceHostedUrl: string | null;
  stripeInvoicePdf: string | null;
  stripeInvoicePaidAt: Date | null;
  stripeInvoiceTax: Cents | null;
};

export type CreateSelfBilledInvoiceInput = SelfBilledInvoiceStripeFields & {
  stripeInvoiceId: string;
  stripeAccountId: string;
  payoutId: string;
  campaignId: string;
  creatorId: string;
};

export class SelfBilledInvoiceExistsError extends Error {
  constructor(payoutId: string) {
    super(`Payout ${payoutId} already has a self-billed invoice`);
    this.name = "SelfBilledInvoiceExistsError";
  }
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  (error as { code?: unknown }).code === "P2002";

export async function createSelfBilledInvoice(
  data: CreateSelfBilledInvoiceInput,
) {
  try {
    return await db.selfBilledInvoice.create({ data });
  } catch (error) {
    if (
      isUniqueViolation(error) &&
      (await findSelfBilledInvoiceByPayoutId(data.payoutId))
    ) {
      throw new SelfBilledInvoiceExistsError(data.payoutId);
    }
    throw error;
  }
}

export function updateSelfBilledInvoice(
  id: string,
  data: SelfBilledInvoiceStripeFields,
) {
  return db.selfBilledInvoice.update({ where: { id }, data });
}
