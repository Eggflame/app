import { utcMidnight } from "@/features/deliverables/tracked-link-daily-clicks";
import { db } from "@/lib/prisma";

const BRAND_VISIBLE_STATUSES = ["active", "completed"] as const;

export const getBrandCampaigns = async (organizationId: string) => {
  return await db.campaign.findMany({
    where: {
      brand: { organizationId },
      status: { in: [...BRAND_VISIBLE_STATUSES] },
    },
    select: {
      id: true,
      name: true,
      status: true,
      startDate: true,
      endDate: true,
      lineItems: {
        select: {
          id: true,
          creator: {
            select: {
              organization: {
                select: { name: true },
              },
            },
          },
          deliverable: {
            select: {
              publishedUrl: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });
};

export type BrandCampaignListItem = Awaited<
  ReturnType<typeof getBrandCampaigns>
>[number];

export const getBrandCampaignDetail = async ({
  organizationId,
  campaignId,
}: {
  organizationId: string;
  campaignId: string;
}) => {
  const campaign = await db.campaign.findFirst({
    where: {
      id: campaignId,
      brand: { organizationId },
      status: { in: [...BRAND_VISIBLE_STATUSES] },
    },
    select: {
      id: true,
      name: true,
      status: true,
      currency: true,
      startDate: true,
      endDate: true,
      invoices: {
        where: {
          stripeInvoiceStatus: { in: ["open", "paid", "uncollectible"] },
        },
        select: {
          id: true,
          stripeInvoiceStatus: true,
          stripeInvoiceAmountDue: true,
          stripeInvoiceDueDate: true,
          stripeInvoiceHostedUrl: true,
          stripeInvoiceCurrency: true,
          stripeInvoiceNumber: true,
          currency: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      lineItems: {
        select: {
          id: true,
          creator: {
            select: {
              organization: {
                select: { name: true },
              },
            },
          },
          deliverable: {
            select: {
              id: true,
              description: true,
              publishedUrl: true,
              publishedAt: true,
              channel: {
                select: {
                  platform: true,
                },
              },
              trackedLink: {
                select: {
                  id: true,
                  destinationUrl: true,
                  filteredClickCount: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!campaign) return null;

  const trackedLinkIds = campaign.lineItems
    .map((item) => item.deliverable?.trackedLink?.id)
    .filter((id): id is string => typeof id === "string");

  const hasValidPeriod =
    campaign.startDate !== null &&
    campaign.endDate !== null &&
    utcMidnight(campaign.endDate) >= utcMidnight(campaign.startDate);

  const dailyClicks =
    trackedLinkIds.length > 0 && hasValidPeriod
      ? await db.trackedLinkDailyClicks.findMany({
          where: {
            trackedLinkId: { in: trackedLinkIds },
            day: {
              gte: new Date(utcMidnight(campaign.startDate as Date)),
              lte: new Date(utcMidnight(campaign.endDate as Date)),
            },
          },
          select: {
            trackedLinkId: true,
            day: true,
            filteredClickCount: true,
          },
          orderBy: { day: "asc" },
        })
      : [];

  return {
    campaign,
    dailyClicks,
  };
};

export type BrandCampaignDetailData = NonNullable<
  Awaited<ReturnType<typeof getBrandCampaignDetail>>
>;
