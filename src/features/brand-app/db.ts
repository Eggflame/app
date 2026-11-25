import { db } from "@/lib/prisma";

const BRAND_VISIBLE_CAMPAIGN_STATUSES = ["active", "completed"] as const;
const BRAND_VISIBLE_INVOICE_STATUSES = [
  "open",
  "paid",
  "uncollectible",
] as const;

export const getBrandForMember = async (
  userId: string,
  activeOrganizationId: string | null | undefined,
) => {
  return await db.brand.findFirst({
    where: {
      organization: { members: { some: { userId } } },
      ...(activeOrganizationId ? { organizationId: activeOrganizationId } : {}),
    },
    select: {
      id: true,
      organizationId: true,
      stripeCustomerId: true,
      billingEmail: true,
      billingAddress: true,
      taxId: true,
      taxIdType: true,
      currency: true,
      paymentTerms: true,
      organization: { select: { id: true, name: true } },
    },
  });
};

export const getBrandActiveCampaignNav = async (organizationId: string) => {
  return await db.campaign.findMany({
    where: {
      brand: { organizationId },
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
  return await db.invoice.count({
    where: {
      brand: { organizationId },
      stripeInvoiceStatus: "open",
    },
  });
};

export const getBrandUnpaidInvoices = async (organizationId: string) => {
  return await db.invoice.findMany({
    where: {
      brand: { organizationId },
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
  return await db.campaign.findMany({
    where: {
      brand: { organizationId },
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
  return await db.deliverable.findMany({
    where: {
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
  return await db.invoice.findMany({
    where: {
      brand: { organizationId },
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
    },
  });
};

export const getBrandTeamMembers = async (organizationId: string) => {
  return await db.member.findMany({
    where: { organizationId },
    select: {
      id: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          accounts: {
            where: { providerId: "credential" },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
};
