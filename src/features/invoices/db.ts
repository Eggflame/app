import { db } from "@/lib/prisma";

// ── Types ───────────────────────────────────────────────────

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

// ── Shared includes ─────────────────────────────────────────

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

// ── DB queries ──────────────────────────────────────────────

export async function createInvoiceRecord(data: {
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
}) {
  return await db.invoice.create({
    data: {
      stripeInvoiceId: data.stripeInvoiceId,
      brandId: data.brandId,
      campaignId: data.campaignId,
      currency: data.currency,
      stripeInvoiceStatus: data.stripeInvoiceStatus ?? null,
      stripeInvoiceAmountDue: data.stripeInvoiceAmountDue ?? null,
      stripeInvoiceAmountPaid: data.stripeInvoiceAmountPaid ?? null,
      stripeInvoiceCurrency: data.stripeInvoiceCurrency ?? null,
      stripeInvoicePaidAt: data.stripeInvoicePaidAt ?? null,
      stripeInvoiceDueDate: data.stripeInvoiceDueDate ?? null,
      stripeInvoiceHostedUrl: data.stripeInvoiceHostedUrl ?? null,
      stripeInvoicePdf: data.stripeInvoicePdf ?? null,
      stripeInvoiceDescription: data.stripeInvoiceDescription ?? null,
    },
  });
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

export async function getAllInvoices() {
  return await db.invoice.findMany({
    include: invoiceInclude,
    orderBy: { createdAt: "desc" },
  });
}

// ── Local enrichment (reads from denormalized fields) ──────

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
