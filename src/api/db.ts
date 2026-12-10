import { trackedLinkUrl } from "@/features/deliverables/tracked-link";
import { deliverableClicks } from "@/features/deliverables/tracked-link-clicks";
import type { Prisma } from "@/generated/prisma/client";
import { asCents } from "@/lib/money";
import { isObjectId } from "@/lib/object-id";
import { db } from "@/lib/prisma";

export type OrganizationKind = "brand" | "creator";

export const findOrganizationKind = async (
  organizationId: string,
): Promise<OrganizationKind | null> => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
    select: {
      brand: { select: { id: true } },
      creator: { select: { id: true } },
    },
  });

  if (organization?.brand) return "brand";
  if (organization?.creator) return "creator";
  return null;
};

export const VISIBLE_CAMPAIGN_STATUSES = [
  "active",
  "completed",
  "cancelled",
] as const;

const campaignScopes = {
  // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: tenant scope; each read spreads the matching foreign key filter from the Keys table beside it
  brand: (organizationId) => ({ brand: { organizationId } }),
  creator: (organizationId) => ({
    lineItems: {
      some: {
        // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: tenant scope; each read spreads the matching foreign key filter from the Keys table beside it
        creator: { organizationId },
        // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: tenant scope; each read spreads the matching foreign key filter from the Keys table beside it
        deliverable: { isNot: null },
      },
    },
  }),
} satisfies Record<
  OrganizationKind,
  (organizationId: string) => Prisma.CampaignWhereInput | null
>;

const invoiceScopes = {
  // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: tenant scope; each read spreads the matching foreign key filter from the Keys table beside it
  brand: (organizationId) => ({ brand: { organizationId } }),
  creator: () => null,
} satisfies Record<
  OrganizationKind,
  (organizationId: string) => Prisma.InvoiceWhereInput | null
>;

const payoutScopes = {
  brand: () => null,
  creator: (organizationId) => ({
    // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: tenant scope; each read spreads the matching foreign key filter from the Keys table beside it
    lineItem: { creator: { organizationId } },
  }),
} satisfies Record<
  OrganizationKind,
  (organizationId: string) => Prisma.PayoutWhereInput | null
>;

const brandIdsOf = async (organizationId: string) => {
  const brand = await db.brand.findUnique({
    where: { organizationId },
    select: { id: true },
  });
  return brand ? [brand.id] : [];
};

const creatorLineItemsOf = async (organizationId: string) => {
  const creator = await db.creator.findUnique({
    where: { organizationId },
    select: { campaignLineItems: { select: { id: true, campaignId: true } } },
  });
  return creator?.campaignLineItems ?? [];
};

const campaignKeys = {
  brand: async (organizationId) => ({
    brandId: { in: await brandIdsOf(organizationId) },
  }),
  creator: async (organizationId) => ({
    id: {
      in: [
        ...new Set(
          (await creatorLineItemsOf(organizationId)).map((l) => l.campaignId),
        ),
      ],
    },
  }),
} satisfies Record<
  OrganizationKind,
  (organizationId: string) => Promise<Prisma.CampaignWhereInput>
>;

const invoiceKeys = {
  brand: async (organizationId) => ({
    brandId: { in: await brandIdsOf(organizationId) },
  }),
  creator: async () => ({}),
} satisfies Record<
  OrganizationKind,
  (organizationId: string) => Promise<Prisma.InvoiceWhereInput>
>;

const payoutKeys = {
  brand: async () => ({}),
  creator: async (organizationId) => ({
    lineItemId: {
      in: (await creatorLineItemsOf(organizationId)).map((l) => l.id),
    },
  }),
} satisfies Record<
  OrganizationKind,
  (organizationId: string) => Promise<Prisma.PayoutWhereInput>
>;

const CREATOR_VISIBLE_CAMPAIGN_STATUSES = ["active", "completed"] as const;

const visibleStatuses = {
  brand: VISIBLE_CAMPAIGN_STATUSES,
  creator: CREATOR_VISIBLE_CAMPAIGN_STATUSES,
} satisfies Record<OrganizationKind, readonly string[]>;

const visibleCampaigns = (
  scope: Prisma.CampaignWhereInput,
  kind: OrganizationKind,
) => ({
  ...scope,
  status: { in: [...visibleStatuses[kind]] },
});

const lineItemScopes: Record<
  OrganizationKind,
  (organizationId: string) => Prisma.CampaignLineItemWhereInput | null
> = {
  brand: () => ({}),
  // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: tenant scope; each read spreads the matching foreign key filter from the Keys table beside it
  creator: (organizationId) => ({ creator: { organizationId } }),
};

const campaignSelect = {
  id: true,
  name: true,
  status: true,
  currency: true,
  brief: true,
  createdAt: true,
  activatedAt: true,
  completedAt: true,
  brand: { select: { id: true, organization: { select: { name: true } } } },
} satisfies Prisma.CampaignSelect;

const toCampaign = ({
  brand,
  createdAt,
  activatedAt,
  completedAt,
  ...campaign
}: Prisma.CampaignGetPayload<{ select: typeof campaignSelect }>) => ({
  ...campaign,
  brand: { id: brand.id, name: brand.organization.name },
  createdAt: createdAt.toISOString(),
  activatedAt: activatedAt?.toISOString() ?? null,
  completedAt: completedAt?.toISOString() ?? null,
});

const deliverableSelect = {
  id: true,
  description: true,
  status: true,
  publishedUrl: true,
  channel: { select: { id: true, handle: true, platform: true } },
  trackedLink: {
    select: { slug: true, clickCount: true, filteredClickCount: true },
  },
  lineItem: {
    select: {
      campaign: { select: { id: true, name: true } },
      creator: {
        select: { id: true, organization: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.DeliverableSelect;

const toDeliverable = ({
  description,
  channel,
  trackedLink,
  lineItem,
  ...deliverable
}: Prisma.DeliverableGetPayload<{ select: typeof deliverableSelect }>) => {
  const clicks = deliverableClicks(trackedLink);

  return {
    ...deliverable,
    campaign: lineItem.campaign,
    creator: {
      id: lineItem.creator.id,
      name: lineItem.creator.organization.name,
    },
    channel: channel
      ? { id: channel.id, name: channel.handle, platform: channel.platform }
      : null,
    brief: description,
    trackedLinkUrl: trackedLink ? trackedLinkUrl(trackedLink.slug) : null,
    clicks: clicks.tracked ? clicks.clicks : null,
  };
};

export const listCampaigns = async ({
  organizationId,
  kind,
  cursor,
  pageSize,
}: {
  organizationId: string;
  kind: OrganizationKind;
  cursor?: string;
  pageSize: number;
}) => {
  const scope = campaignScopes[kind](organizationId);

  if (!scope) return { data: [], nextCursor: null };

  const rows = await db.campaign.findMany({
    where: {
      ...visibleCampaigns(scope, kind),
      AND: [await campaignKeys[kind](organizationId)],
      ...(cursor ? { id: { lt: cursor } } : {}),
    },
    orderBy: { id: "desc" },
    take: pageSize + 1,
    select: campaignSelect,
  });

  const page = rows.slice(0, pageSize);

  return {
    data: page.map(toCampaign),
    nextCursor: rows.length > pageSize ? (page.at(-1)?.id ?? null) : null,
  };
};

type ScopedRead = {
  organizationId: string;
  kind: OrganizationKind;
  id: string;
};

export const findCampaign = async ({
  organizationId,
  kind,
  id,
}: ScopedRead) => {
  const scope = campaignScopes[kind](organizationId);
  const lineItemScope = lineItemScopes[kind](organizationId);

  if (!scope || !lineItemScope || !isObjectId(id)) return null;

  const campaign = await db.campaign.findFirst({
    where: { ...visibleCampaigns(scope, kind), id },
    select: campaignSelect,
  });

  if (!campaign) return null;

  // biome-ignore lint/plugin/no-unbounded-find-many: line items of one campaign
  const lineItems = await db.campaignLineItem.findMany({
    where: { campaignId: id },
    select: { id: true },
  });
  // biome-ignore lint/plugin/no-unbounded-find-many: deliverables of one campaign
  const deliverables = await db.deliverable.findMany({
    where: {
      lineItemId: { in: lineItems.map((l) => l.id) },
      lineItem: { ...lineItemScope, campaignId: id },
    },
    orderBy: { id: "asc" },
    select: deliverableSelect,
  });

  return {
    ...toCampaign(campaign),
    deliverables: deliverables.map(toDeliverable),
  };
};

export const findDeliverable = async ({
  organizationId,
  kind,
  id,
}: ScopedRead) => {
  const scope = campaignScopes[kind](organizationId);
  const lineItemScope = lineItemScopes[kind](organizationId);

  if (!scope || !lineItemScope || !isObjectId(id)) return null;

  const deliverable = await db.deliverable.findFirst({
    where: {
      id,
      lineItem: { ...lineItemScope, campaign: visibleCampaigns(scope, kind) },
    },
    select: deliverableSelect,
  });

  return deliverable ? toDeliverable(deliverable) : null;
};

const invoiceSelect = {
  id: true,
  currency: true,
  createdAt: true,
  stripeInvoiceNumber: true,
  stripeInvoiceStatus: true,
  stripeInvoiceAmountDue: true,
  stripeInvoiceAmountPaid: true,
  stripeInvoiceTax: true,
  stripeInvoiceHostedUrl: true,
  stripeInvoicePdf: true,
  stripeInvoiceDueDate: true,
  stripeInvoicePaidAt: true,
  stripeInvoiceVoidedAt: true,
  campaign: { select: { id: true, name: true } },
} satisfies Prisma.InvoiceSelect;

const toInvoice = (
  invoice: Prisma.InvoiceGetPayload<{ select: typeof invoiceSelect }>,
) => ({
  id: invoice.id,
  campaign: invoice.campaign,
  status: invoice.stripeInvoiceStatus ?? "",
  number: invoice.stripeInvoiceNumber,
  currency: invoice.currency,
  amountDue: asCents(invoice.stripeInvoiceAmountDue),
  amountPaid: asCents(invoice.stripeInvoiceAmountPaid),
  tax: asCents(invoice.stripeInvoiceTax),
  hostedUrl: invoice.stripeInvoiceHostedUrl,
  pdfUrl: invoice.stripeInvoicePdf,
  dueDate: invoice.stripeInvoiceDueDate?.toISOString() ?? null,
  paidAt: invoice.stripeInvoicePaidAt?.toISOString() ?? null,
  voidedAt: invoice.stripeInvoiceVoidedAt?.toISOString() ?? null,
  createdAt: invoice.createdAt.toISOString(),
});

export const listInvoices = async ({
  organizationId,
  kind,
  cursor,
  pageSize,
}: {
  organizationId: string;
  kind: OrganizationKind;
  cursor?: string;
  pageSize: number;
}) => {
  const scope = invoiceScopes[kind](organizationId);

  if (!scope) return null;

  const rows = await db.invoice.findMany({
    where: {
      ...scope,
      ...(await invoiceKeys[kind](organizationId)),
      stripeInvoiceStatus: { notIn: ["draft"], not: null },
      ...(cursor ? { id: { lt: cursor } } : {}),
    },
    orderBy: { id: "desc" },
    take: pageSize + 1,
    select: invoiceSelect,
  });

  const page = rows.slice(0, pageSize);

  return {
    data: page.map(toInvoice),
    nextCursor: rows.length > pageSize ? (page.at(-1)?.id ?? null) : null,
  };
};

const payoutSelect = {
  id: true,
  createdAt: true,
  stripeTransferId: true,
  stripeTransferAmount: true,
  stripeTransferCurrency: true,
  creatorCurrencyAmount: true,
  creatorCurrency: true,
  campaign: { select: { id: true, name: true } },
  selfBilledInvoice: {
    select: { stripeInvoiceNumber: true, stripeInvoicePdf: true },
  },
} satisfies Prisma.PayoutSelect;

const toPayout = (
  payout: Prisma.PayoutGetPayload<{ select: typeof payoutSelect }>,
) => ({
  id: payout.id,
  campaign: payout.campaign,
  status: payout.stripeTransferId
    ? ("released" as const)
    : ("pending" as const),
  transferAmount: asCents(payout.stripeTransferAmount),
  transferCurrency: payout.stripeTransferCurrency,
  landedAmount: asCents(payout.creatorCurrencyAmount),
  landedCurrency: payout.creatorCurrency,
  selfBilledInvoice: payout.selfBilledInvoice
    ? {
        number: payout.selfBilledInvoice.stripeInvoiceNumber,
        pdfUrl: payout.selfBilledInvoice.stripeInvoicePdf,
      }
    : null,
  createdAt: payout.createdAt.toISOString(),
});

export const listPayouts = async ({
  organizationId,
  kind,
  cursor,
  pageSize,
}: {
  organizationId: string;
  kind: OrganizationKind;
  cursor?: string;
  pageSize: number;
}) => {
  const scope = payoutScopes[kind](organizationId);

  if (!scope) return null;

  const rows = await db.payout.findMany({
    where: {
      ...scope,
      ...(await payoutKeys[kind](organizationId)),
      ...(cursor ? { id: { lt: cursor } } : {}),
    },
    orderBy: { id: "desc" },
    take: pageSize + 1,
    select: payoutSelect,
  });

  const page = rows.slice(0, pageSize);

  return {
    data: page.map(toPayout),
    nextCursor: rows.length > pageSize ? (page.at(-1)?.id ?? null) : null,
  };
};
