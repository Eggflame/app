import type Stripe from "stripe";
import { db } from "@/lib/prisma";
import { getStripeInvoice } from "./stripe";

// ── Types ───────────────────────────────────────────────────

export type InvoiceWithRelations = Awaited<
  ReturnType<typeof getInvoiceById>
> & {};

export type EnrichedInvoice = {
  id: string;
  stripeInvoiceId: string;
  createdAt: Date;
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string };
  campaign: { id: string; name: string };
  // Live Stripe data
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
  brand: { select: { id: true, name: true, slug: true } },
  campaign: {
    select: {
      id: true,
      name: true,
      creator: {
        select: {
          id: true,
          name: true,
          slug: true,
          stripeAccountId: true,
        },
      },
    },
  },
} as const;

// ── DB queries ──────────────────────────────────────────────

export async function createInvoiceRecord(data: {
  stripeInvoiceId: string;
  brandId: string;
  campaignId: string;
}) {
  return await db.invoice.create({
    data: {
      stripeInvoiceId: data.stripeInvoiceId,
      brandId: data.brandId,
      campaignId: data.campaignId,
    },
  });
}

export async function getInvoiceById(id: string) {
  return await db.invoice.findUnique({
    where: { id },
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

export async function getInvoicesByCreatorId(creatorId: string) {
  return await db.invoice.findMany({
    where: { campaign: { creatorId } },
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

// ── Stripe enrichment ───────────────────────────────────────

function extractLineItemDescription(
  stripeInvoice: Stripe.Invoice,
): string | null {
  const lines = stripeInvoice.lines?.data;
  if (lines && lines.length > 0) {
    return lines[0].description ?? null;
  }
  return null;
}

export async function enrichInvoice(
  invoice: NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>,
): Promise<EnrichedInvoice> {
  const stripeInvoice = await getStripeInvoice(invoice.stripeInvoiceId);

  const creator = invoice.campaign.creator;
  if (!creator) {
    throw new Error(
      `Invoice ${invoice.id} has a campaign with no creator assigned`,
    );
  }

  return {
    id: invoice.id,
    stripeInvoiceId: invoice.stripeInvoiceId,
    createdAt: invoice.createdAt,
    brand: invoice.brand,
    creator: { id: creator.id, name: creator.name, slug: creator.slug },
    campaign: { id: invoice.campaign.id, name: invoice.campaign.name },
    // Live Stripe data
    amountDue: stripeInvoice.amount_due,
    amountPaid: stripeInvoice.amount_paid,
    currency: stripeInvoice.currency,
    status: stripeInvoice.status ?? "unknown",
    hostedInvoiceUrl: stripeInvoice.hosted_invoice_url ?? null,
    invoicePdf: stripeInvoice.invoice_pdf ?? null,
    paidAt: stripeInvoice.status_transitions?.paid_at
      ? new Date(stripeInvoice.status_transitions.paid_at * 1000)
      : null,
    dueDate: stripeInvoice.due_date
      ? new Date(stripeInvoice.due_date * 1000)
      : null,
    description: extractLineItemDescription(stripeInvoice),
  };
}

export async function enrichInvoices(
  invoices: NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>[],
): Promise<EnrichedInvoice[]> {
  return await Promise.all(invoices.map(enrichInvoice));
}
