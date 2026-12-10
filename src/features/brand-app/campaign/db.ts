import { db } from "@/lib/prisma";
import { campaignChartPeriod } from "../campaign-period";

const BRAND_VISIBLE_STATUSES = ["active", "completed"] as const;

export const getBrandCampaigns = async (organizationId: string) => {
  // biome-ignore lint/plugin/no-unbounded-find-many: #891 pages this list
  return await db.campaign.findMany({
    where: {
      // biome-ignore lint/plugin/no-relation-filter-without-foreign-key: slow brand campaign list (#1027)
      brand: { organizationId },
      status: { in: [...BRAND_VISIBLE_STATUSES] },
    },
    select: {
      id: true,
      name: true,
      status: true,
      targetDate: true,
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
  today = new Date(),
}: {
  organizationId: string;
  campaignId: string;
  today?: Date;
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
      targetDate: true,
      activatedAt: true,
      completedAt: true,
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
              deadline: true,
              status: true,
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

  const period = campaignChartPeriod(
    {
      status: campaign.status,
      activatedAt: campaign.activatedAt,
      completedAt: campaign.completedAt,
      deadlines: campaign.lineItems.map((item) => item.deliverable?.deadline),
    },
    today,
  );

  const dailyClicks =
    trackedLinkIds.length > 0 && period
      ? // biome-ignore lint/plugin/no-unbounded-find-many: daily clicks of one campaign's links in one period
        await db.trackedLinkDailyClicks.findMany({
          where: {
            trackedLinkId: { in: trackedLinkIds },
            day: {
              gte: period.start,
              lte: period.end,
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
