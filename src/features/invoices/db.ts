import {
  campaignInvoiceTotals,
  storedInvoiceLine,
} from "@/features/campaigns/invoice-totals";
import { creatorVatSelect } from "@/features/self-billed-invoices/vat-treatment";
import { asCents, type Cents, sumCents } from "@/lib/money";
import { db } from "@/lib/prisma";

export type EnrichedInvoice = {
  id: string;
  stripeInvoiceId: string;
  invoiceNumber: string | null;
  createdAt: Date;
  brand: { id: string; organizationId: string; name: string; slug: string };
  campaign: {
    id: string;
    name: string;
    totalCents: Cents;
    platformFeeCents: Cents;
  };
  lineItems: {
    id: string;
    description: string;
    amountCents: Cents;
    creatorId: string;
    creatorName: string;
  }[];
  amountDue: Cents | null;
  amountPaid: Cents;
  taxCents: Cents | null;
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
      organizationId: true,
      organization: { select: { name: true, slug: true } },
    },
  },
  campaign: {
    select: {
      id: true,
      name: true,
      platformFeeAmount: true,
      lineItems: {
        select: {
          id: true,
          description: true,
          amount: true,
          creator: {
            select: {
              id: true,
              organization: { select: { name: true } },
              ...creatorVatSelect,
            },
          },
        },
      },
    },
  },
} as const;

export type CreateInvoiceRecordInput = {
  stripeInvoiceId: string;
  brandId: string;
  campaignId: string;
  currency: string;
  stripeInvoiceNumber?: string | null;
  stripeInvoiceStatus?: string | null;
  stripeInvoiceAmountDue?: Cents | null;
  stripeInvoiceAmountPaid?: Cents | null;
  stripeInvoiceTax?: Cents | null;
  stripeInvoiceCurrency?: string | null;
  stripeInvoicePaidAt?: Date | null;
  stripeInvoiceVoidedAt?: Date | null;
  stripeInvoiceDueDate?: Date | null;
  stripeInvoiceFinalizedAt?: Date | null;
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
    stripeInvoiceNumber?: string | null;
    stripeInvoiceStatus?: string | null;
    stripeInvoiceAmountDue?: Cents | null;
    stripeInvoiceAmountPaid?: Cents | null;
    stripeInvoiceTax?: Cents | null;
    stripeInvoiceCurrency?: string | null;
    stripeInvoicePaidAt?: Date | null;
    stripeInvoiceVoidedAt?: Date | null;
    stripeInvoiceDueDate?: Date | null;
    stripeInvoiceFinalizedAt?: Date | null;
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

export async function updateInvoiceAdjustments(
  id: string,
  data: { amountRefunded: Cents; amountCredited: Cents },
) {
  return await db.invoice.update({ where: { id }, data });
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

export async function getPaidInvoiceForCampaign(campaignId: string) {
  return await db.invoice.findFirst({
    where: { campaignId, stripeInvoiceStatus: "paid" },
    select: { id: true },
  });
}

export async function getVoidedInvoicesForCampaign(campaignId: string) {
  // biome-ignore lint/plugin/no-unbounded-find-many: invoices of one campaign
  return await db.invoice.findMany({
    where: { campaignId, stripeInvoiceStatus: "void" },
    select: {
      id: true,
      stripeInvoiceNumber: true,
      stripeInvoiceVoidedAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

/** Every invoice ever raised for a campaign, newest first, voided ones included. */
export async function getInvoiceHistoryForCampaign(campaignId: string) {
  // biome-ignore lint/plugin/no-unbounded-find-many: invoices of one campaign
  const invoices = await db.invoice.findMany({
    where: { campaignId },
    select: {
      id: true,
      stripeInvoiceId: true,
      stripeInvoiceNumber: true,
      stripeInvoiceStatus: true,
      stripeInvoiceAmountDue: true,
      stripeInvoiceAmountPaid: true,
      stripeInvoicePaidAt: true,
      stripeInvoiceVoidedAt: true,
      stripeInvoiceDueDate: true,
      currency: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
  return invoices.map((invoice) => ({
    ...invoice,
    stripeInvoiceAmountDue: asCents(invoice.stripeInvoiceAmountDue),
    stripeInvoiceAmountPaid: asCents(invoice.stripeInvoiceAmountPaid),
  }));
}

export async function setInvoiceFundsAvailableAt(
  id: string,
  fundsAvailableAt: Date,
) {
  await db.invoice.update({ where: { id }, data: { fundsAvailableAt } });
}

export async function getLatestInvoiceForCampaign(campaignId: string) {
  return await db.invoice.findFirst({
    where: { campaignId },
    orderBy: { createdAt: "desc" },
  });
}

/** Compact invoice projection for the campaign-detail lifecycle panel. */
export async function getInvoiceSummaryByCampaignId(campaignId: string) {
  const invoice = await db.invoice.findFirst({
    where: { campaignId },
    select: {
      id: true,
      stripeInvoiceId: true,
      stripeInvoiceStatus: true,
      stripeInvoicePaidAt: true,
      stripeInvoiceDueDate: true,
      stripeInvoiceAmountDue: true,
      stripeInvoiceTax: true,
      currency: true,
      createdAt: true,
      fundsAvailableAt: true,
      amountRefunded: true,
      amountCredited: true,
    },
    orderBy: { createdAt: "desc" },
  });
  return (
    invoice && {
      ...invoice,
      stripeInvoiceAmountDue: asCents(invoice.stripeInvoiceAmountDue),
      stripeInvoiceTax: asCents(invoice.stripeInvoiceTax),
      amountRefunded: asCents(invoice.amountRefunded),
      amountCredited: asCents(invoice.amountCredited),
    }
  );
}

export async function deleteInvoiceById(id: string) {
  await db.invoice.delete({ where: { id } });
}

/** The campaign's newest non-void invoice: draft, open, paid, or uncollectible. */
export async function getLiveInvoiceForCampaign(campaignId: string) {
  return await db.invoice.findFirst({
    where: { campaignId, NOT: { stripeInvoiceStatus: "void" } },
    orderBy: { createdAt: "desc" },
  });
}

export async function getDraftInvoicesForCampaign(campaignId: string) {
  // biome-ignore lint/plugin/no-unbounded-find-many: invoices of one campaign
  return await db.invoice.findMany({
    where: { campaignId, stripeInvoiceStatus: "draft" },
    select: { id: true, stripeInvoiceId: true },
  });
}

export async function deleteInvoicesByCampaignId(campaignId: string) {
  await db.invoice.deleteMany({ where: { campaignId } });
}

export async function getAllInvoices() {
  // biome-ignore lint/plugin/no-unbounded-find-many: #891 pages this list
  return await db.invoice.findMany({
    include: invoiceInclude,
    orderBy: { createdAt: "desc" },
  });
}

export function toEnrichedInvoice(
  invoice: NonNullable<Awaited<ReturnType<typeof getInvoiceById>>>,
): EnrichedInvoice {
  const totals = campaignInvoiceTotals({
    lines: invoice.campaign.lineItems.map(storedInvoiceLine),
    platformFeeAmount: asCents(invoice.campaign.platformFeeAmount),
  });
  return {
    id: invoice.id,
    stripeInvoiceId: invoice.stripeInvoiceId,
    invoiceNumber: invoice.stripeInvoiceNumber ?? null,
    createdAt: invoice.createdAt,
    brand: {
      id: invoice.brand.id,
      organizationId: invoice.brand.organizationId,
      name: invoice.brand.organization.name,
      slug: invoice.brand.organization.slug,
    },
    campaign: {
      id: invoice.campaign.id,
      name: invoice.campaign.name,
      totalCents: totals.total,
      platformFeeCents: totals.platformFee,
    },
    lineItems: invoice.campaign.lineItems.map((li) => ({
      id: li.id,
      description: li.description,
      amountCents: asCents(li.amount),
      creatorId: li.creator.id,
      creatorName: li.creator.organization.name,
    })),
    amountDue: asCents(invoice.stripeInvoiceAmountDue),
    amountPaid: asCents(invoice.stripeInvoiceAmountPaid) ?? sumCents(),
    taxCents: asCents(invoice.stripeInvoiceTax),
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

/** The invoice with what its email to the extra recipients shows. */
export async function getInvoiceForRecipientEmail(invoiceId: string) {
  return await db.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true,
      currency: true,
      stripeInvoiceNumber: true,
      stripeInvoiceStatus: true,
      stripeInvoiceAmountDue: true,
      stripeInvoiceCurrency: true,
      stripeInvoiceDueDate: true,
      stripeInvoiceHostedUrl: true,
      stripeInvoicePdf: true,
      campaign: { select: { name: true } },
      brand: {
        select: {
          billingEmail: true,
          invoiceRecipients: true,
          organization: { select: { name: true } },
        },
      },
    },
  });
}

/**
 * Claims the email of one invoice to one address. Returns false when the
 * address already holds the claim: the unique index on invoice and address
 * decides, so two deliveries at once cannot both win.
 */
export async function claimInvoiceRecipientEmail(
  invoiceId: string,
  email: string,
): Promise<boolean> {
  try {
    await db.invoiceRecipientEmail.create({ data: { invoiceId, email } });
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === "P2002") return false;
    throw error;
  }
}

/** Gives a claim back after a failed send, so a later `invoice.sent` retries it. */
export async function releaseInvoiceRecipientEmail(
  invoiceId: string,
  email: string,
) {
  await db.invoiceRecipientEmail.deleteMany({ where: { invoiceId, email } });
}
