import type Stripe from "stripe";
import { db } from "@/lib/prisma";
import { getStripeInvoice, getStripeTransfer } from "./stripe";

// ── Types ───────────────────────────────────────────────────

export type InvoiceWithRelations = Awaited<
  ReturnType<typeof getInvoiceById>
> & {};

export type EnrichedInvoice = {
  id: string;
  stripeInvoiceId: string;
  stripeTransferId: string | null;
  platformFeeRate: number;
  createdAt: Date;
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string };
  campaign: { id: string; name: string } | null;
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
  // Transfer data (if payout released)
  transfer: {
    id: string;
    amount: number;
    currency: string;
    created: Date;
  } | null;
};

// ── DB queries ──────────────────────────────────────────────

export async function createInvoiceRecord(data: {
  stripeInvoiceId: string;
  platformFeeRate: number;
  brandId: string;
  creatorId: string;
  campaignId?: string;
}) {
  return await db.invoice.create({
    data: {
      stripeInvoiceId: data.stripeInvoiceId,
      platformFeeRate: data.platformFeeRate,
      brandId: data.brandId,
      creatorId: data.creatorId,
      campaignId: data.campaignId || undefined,
    },
  });
}

export async function getInvoiceById(id: string) {
  return await db.invoice.findUnique({
    where: { id },
    include: {
      brand: { select: { id: true, name: true, slug: true } },
      creator: {
        select: {
          id: true,
          name: true,
          slug: true,
          stripeAccountId: true,
        },
      },
      campaign: { select: { id: true, name: true } },
    },
  });
}

export async function getInvoicesByBrandId(brandId: string) {
  return await db.invoice.findMany({
    where: { brandId },
    include: {
      brand: { select: { id: true, name: true, slug: true } },
      creator: {
        select: {
          id: true,
          name: true,
          slug: true,
          stripeAccountId: true,
        },
      },
      campaign: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getInvoicesByCreatorId(creatorId: string) {
  return await db.invoice.findMany({
    where: { creatorId },
    include: {
      brand: { select: { id: true, name: true, slug: true } },
      creator: {
        select: {
          id: true,
          name: true,
          slug: true,
          stripeAccountId: true,
        },
      },
      campaign: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getAllInvoices() {
  return await db.invoice.findMany({
    include: {
      brand: { select: { id: true, name: true, slug: true } },
      creator: {
        select: {
          id: true,
          name: true,
          slug: true,
          stripeAccountId: true,
        },
      },
      campaign: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function updateInvoiceTransfer(
  invoiceId: string,
  stripeTransferId: string,
) {
  return await db.invoice.update({
    where: { id: invoiceId },
    data: { stripeTransferId },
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

  let transfer: EnrichedInvoice["transfer"] = null;
  if (invoice.stripeTransferId) {
    const stripeTransfer = await getStripeTransfer(invoice.stripeTransferId);
    transfer = {
      id: stripeTransfer.id,
      amount: stripeTransfer.amount,
      currency: stripeTransfer.currency,
      created: new Date(stripeTransfer.created * 1000),
    };
  }

  return {
    id: invoice.id,
    stripeInvoiceId: invoice.stripeInvoiceId,
    stripeTransferId: invoice.stripeTransferId,
    platformFeeRate: invoice.platformFeeRate,
    createdAt: invoice.createdAt,
    brand: invoice.brand,
    creator: invoice.creator,
    campaign: invoice.campaign,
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
    transfer,
  };
}

export async function enrichInvoices(
  invoices: NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>[],
): Promise<EnrichedInvoice[]> {
  return await Promise.all(invoices.map(enrichInvoice));
}

// ── Creator payout summary ──────────────────────────────────

export type PayoutSummary = {
  totalEarned: number;
  pendingAmount: number;
  recentPayouts: {
    date: Date;
    amount: number;
    campaignName: string | null;
  }[];
};

export async function getCreatorPayoutSummary(
  creatorId: string,
): Promise<PayoutSummary> {
  const invoices = await getInvoicesByCreatorId(creatorId);
  const enriched = await enrichInvoices(
    invoices as NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>[],
  );

  let totalEarned = 0;
  let pendingAmount = 0;
  const releasedPayouts: PayoutSummary["recentPayouts"] = [];

  for (const inv of enriched) {
    const creatorAmount = inv.transfer
      ? inv.transfer.amount
      : inv.amountPaid - (inv.amountPaid * inv.platformFeeRate) / 100;

    if (inv.stripeTransferId) {
      totalEarned += inv.transfer ? inv.transfer.amount : creatorAmount;
      releasedPayouts.push({
        date: inv.transfer?.created ?? inv.createdAt,
        amount: inv.transfer ? inv.transfer.amount : creatorAmount,
        campaignName: inv.campaign?.name ?? null,
      });
    } else if (inv.status === "paid") {
      pendingAmount += creatorAmount;
    }
  }

  // Sort by date descending, take last 5
  releasedPayouts.sort((a, b) => b.date.getTime() - a.date.getTime());
  const recentPayouts = releasedPayouts.slice(0, 5);

  return { totalEarned, pendingAmount, recentPayouts };
}
