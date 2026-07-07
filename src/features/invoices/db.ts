import { db } from "@/lib/prisma";

export type InvoiceWithRelations = Awaited<
  ReturnType<typeof getInvoiceById>
> & {};

export type EnrichedInvoice = {
  id: string;
  stripeInvoiceId: string;
  createdAt: Date;
  brand: { id: string; name: string; slug: string };
  campaign: { id: string; name: string; totalCents: number };
  amountDue: number;
  amountPaid: number;
  currency: string;
  status: string;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
  paidAt: Date | null;
  dueDate: Date | null;
  description: string | null;
};

const invoiceInclude = {
  brand: {
    select: {
      id: true,
      organization: { select: { name: true, slug: true } },
    },
  },
  campaign: {
    select: {
      id: true,
      name: true,
      platformFeeAmount: true,
      lineItems: { select: { amount: true } },
    },
  },
} as const;

export type CreateInvoiceRecordInput = {
  stripeInvoiceId: string;
  brandId: string;
  campaignId: string;
  currency: string;
  stripeInvoiceStatus?: string | null;
  stripeInvoiceAmountDue?: number | null;
  stripeInvoiceAmountPaid?: number | null;
  stripeInvoiceCurrency?: string | null;
  stripeInvoicePaidAt?: Date | null;
  stripeInvoiceDueDate?: Date | null;
  stripeInvoiceHostedUrl?: string | null;
  stripeInvoicePdf?: string | null;
  stripeInvoiceDescription?: string | null;
};

// Callers build the Stripe-mirror fields via `extractStripeInvoiceFields`,
// which already coalesces to null, so forward the payload as-is.
export async function createInvoiceRecord(data: CreateInvoiceRecordInput) {
  return await db.invoice.create({ data });
}

export async function updateInvoiceStripeFields(
  id: string,
  data: {
    stripeInvoiceStatus?: string | null;
    stripeInvoiceAmountDue?: number | null;
    stripeInvoiceAmountPaid?: number | null;
    stripeInvoiceCurrency?: string | null;
    stripeInvoicePaidAt?: Date | null;
    stripeInvoiceDueDate?: Date | null;
    stripeInvoiceHostedUrl?: string | null;
    stripeInvoicePdf?: string | null;
    stripeInvoiceDescription?: string | null;
  },
) {
  return await db.invoice.update({
    where: { id },
    data,
  });
}

export async function getInvoiceById(id: string) {
  return await db.invoice.findUnique({
    where: { id },
    include: invoiceInclude,
  });
}

export async function getInvoiceByStripeId(stripeInvoiceId: string) {
  return await db.invoice.findUnique({
    where: { stripeInvoiceId },
    include: invoiceInclude,
  });
}

export async function getInvoicesByBrandId(brandId: string) {
  return await db.invoice.findMany({
    where: { brandId },
    include: invoiceInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function getPaidInvoiceForCampaign(campaignId: string) {
  return await db.invoice.findFirst({
    where: { campaignId, stripeInvoiceStatus: "paid" },
    select: { id: true },
  });
}

export async function getLatestInvoiceForCampaign(campaignId: string) {
  return await db.invoice.findFirst({
    where: { campaignId },
    orderBy: { createdAt: "desc" },
  });
}

/** Compact invoice projection for the campaign-detail lifecycle panel. */
export async function getInvoiceSummaryByCampaignId(campaignId: string) {
  return await db.invoice.findFirst({
    where: { campaignId },
    select: {
      id: true,
      stripeInvoiceId: true,
      stripeInvoiceStatus: true,
      stripeInvoicePaidAt: true,
      stripeInvoiceDueDate: true,
      stripeInvoiceAmountDue: true,
      currency: true,
      createdAt: true,
    },
  });
}

export async function deleteInvoiceById(id: string) {
  await db.invoice.delete({ where: { id } });
}

export async function getAllInvoices() {
  return await db.invoice.findMany({
    include: invoiceInclude,
    orderBy: { createdAt: "desc" },
  });
}

export function toEnrichedInvoice(
  invoice: NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>,
): EnrichedInvoice {
  return {
    id: invoice.id,
    stripeInvoiceId: invoice.stripeInvoiceId,
    createdAt: invoice.createdAt,
    brand: {
      id: invoice.brand.id,
      name: invoice.brand.organization.name,
      slug: invoice.brand.organization.slug,
    },
    campaign: {
      id: invoice.campaign.id,
      name: invoice.campaign.name,
      totalCents:
        invoice.campaign.lineItems.reduce((sum, li) => sum + li.amount, 0) +
        invoice.campaign.platformFeeAmount,
    },
    amountDue: invoice.stripeInvoiceAmountDue ?? 0,
    amountPaid: invoice.stripeInvoiceAmountPaid ?? 0,
    currency: invoice.currency,
    status: invoice.stripeInvoiceStatus ?? "unknown",
    hostedInvoiceUrl: invoice.stripeInvoiceHostedUrl ?? null,
    invoicePdf: invoice.stripeInvoicePdf ?? null,
    paidAt: invoice.stripeInvoicePaidAt ?? null,
    dueDate: invoice.stripeInvoiceDueDate ?? null,
    description: invoice.stripeInvoiceDescription ?? null,
  };
}

export function toEnrichedInvoices(
  invoices: NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>[],
): EnrichedInvoice[] {
  return invoices.map(toEnrichedInvoice);
}
