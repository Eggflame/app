import { db } from "@/lib/prisma";

const BRAND_VISIBLE_CAMPAIGN_STATUSES = ["active", "completed"] as const;
const BRAND_VISIBLE_INVOICE_STATUSES = [
  "open",
  "paid",
  "uncollectible",
] as const;

const brandScope = async (organizationId: string) => {
  const brand = await db.brand.findUnique({
    where: { organizationId },
    select: { id: true },
  });
  return brand ? { brandId: brand.id, brand: { organizationId } } : null;
};

export const getBrandActiveCampaignNav = async (organizationId: string) => {
  const scope = await brandScope(organizationId);
  if (!scope) return [];
  // biome-ignore lint/plugin/no-unbounded-find-many: active campaigns of one brand
  return await db.campaign.findMany({
    where: {
      ...scope,
      status: "active",
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }],
  });
};

export const getBrandUnpaidInvoiceCount = async (organizationId: string) => {
  const scope = await brandScope(organizationId);
  if (!scope) return 0;
  return await db.invoice.count({
    where: {
      ...scope,
      stripeInvoiceStatus: "open",
    },
  });
};

export const getBrandUnpaidInvoices = async (organizationId: string) => {
  const scope = await brandScope(organizationId);
  if (!scope) return [];
  // biome-ignore lint/plugin/no-unbounded-find-many: open invoices of one brand
  return await db.invoice.findMany({
    where: {
      ...scope,
      stripeInvoiceStatus: "open",
    },
    select: {
      id: true,
      currency: true,
      stripeInvoiceNumber: true,
      stripeInvoiceStatus: true,
      stripeInvoiceAmountDue: true,
      stripeInvoiceDueDate: true,
      stripeInvoiceFinalizedAt: true,
      stripeInvoiceHostedUrl: true,
      campaign: { select: { id: true, name: true } },
    },
    orderBy: [
      { stripeInvoiceDueDate: "asc" },
      { stripeInvoiceFinalizedAt: "desc" },
    ],
  });
};

export const getBrandActiveCampaignsForHome = async (
  organizationId: string,
) => {
  const scope = await brandScope(organizationId);
  if (!scope) return [];
  // biome-ignore lint/plugin/no-unbounded-find-many: active campaigns of one brand
  return await db.campaign.findMany({
    where: {
      ...scope,
      status: "active",
    },
    select: {
      id: true,
      name: true,
      targetDate: true,
      activatedAt: true,
      lineItems: {
        select: {
          creator: {
            select: {
              id: true,
              organization: { select: { name: true } },
            },
          },
          deliverable: {
            select: {
              id: true,
              publishedUrl: true,
              deadline: true,
              trackedLink: {
                select: {
                  id: true,
                  filteredClickCount: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }],
  });
};

export const getBrandDailyClicksForLinks = async (
  organizationId: string,
  trackedLinkIds: string[],
  from: Date,
  to: Date,
) => {
  if (trackedLinkIds.length === 0) return [];
  // biome-ignore lint/plugin/no-unbounded-find-many: daily clicks of the given links in one period
  return await db.trackedLinkDailyClicks.findMany({
    where: {
      trackedLinkId: { in: trackedLinkIds },
      trackedLink: {
        deliverable: {
          lineItem: {
            campaign: {
              brand: { organizationId },
              status: { in: [...BRAND_VISIBLE_CAMPAIGN_STATUSES] },
            },
          },
        },
      },
      day: { gte: from, lte: to },
    },
    select: {
      trackedLinkId: true,
      day: true,
      filteredClickCount: true,
    },
    orderBy: { day: "asc" },
  });
};

export const getBrandLatestPosts = async (organizationId: string, take = 5) => {
  const scope = await brandScope(organizationId);
  if (!scope) return [];
  // biome-ignore lint/plugin/no-unbounded-find-many: visible campaigns of one brand
  const campaigns = await db.campaign.findMany({
    where: { ...scope, status: { in: [...BRAND_VISIBLE_CAMPAIGN_STATUSES] } },
    select: { lineItems: { select: { id: true } } },
  });
  return await db.deliverable.findMany({
    where: {
      lineItemId: {
        in: campaigns.flatMap((c) => c.lineItems.map((item) => item.id)),
      },
      publishedUrl: { not: null },
      lineItem: {
        campaign: {
          brand: { organizationId },
          status: { in: [...BRAND_VISIBLE_CAMPAIGN_STATUSES] },
        },
      },
    },
    select: {
      id: true,
      publishedUrl: true,
      publishedAt: true,
      channel: { select: { platform: true } },
      trackedLink: { select: { filteredClickCount: true } },
      lineItem: {
        select: {
          creator: { select: { organization: { select: { name: true } } } },
          campaign: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    take,
  });
};

export const getBrandInvoices = async (organizationId: string) => {
  const scope = await brandScope(organizationId);
  if (!scope) return [];
  // biome-ignore lint/plugin/no-unbounded-find-many: #891 pages this list
  return await db.invoice.findMany({
    where: {
      ...scope,
      stripeInvoiceStatus: { in: [...BRAND_VISIBLE_INVOICE_STATUSES] },
    },
    select: {
      id: true,
      currency: true,
      stripeInvoiceNumber: true,
      stripeInvoiceStatus: true,
      stripeInvoiceAmountDue: true,
      stripeInvoiceDueDate: true,
      stripeInvoiceFinalizedAt: true,
      stripeInvoiceHostedUrl: true,
      campaign: { select: { id: true, name: true } },
    },
    orderBy: [{ stripeInvoiceFinalizedAt: "desc" }, { createdAt: "desc" }],
  });
};

export const getBrandBillingSettings = async (organizationId: string) => {
  return await db.brand.findUnique({
    where: { organizationId },
    select: {
      id: true,
      billingEmail: true,
      billingAddress: true,
      taxId: true,
      taxIdType: true,
      currency: true,
      paymentTerms: true,
      invoiceRecipients: true,
    },
  });
};
