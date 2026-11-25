import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  getBrandCampaignDetail,
  getBrandCampaigns,
} from "@/features/brand-app/campaign/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.campaign.findMany, []);
  resolve(db.campaign.findFirst, null);
  resolve(db.trackedLinkDailyClicks.findMany, []);
});

describe("getBrandCampaigns", () => {
  it("scopes to the brand organization, includes active and completed only, ignores archivedAt, and selects no sensitive fields", async () => {
    await getBrandCampaigns("org_1");

    expect(db.campaign.findMany).toHaveBeenCalledWith({
      where: {
        brand: { organizationId: "org_1" },
        status: { in: ["active", "completed"] },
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
      orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }],
    });
  });

  it("returns the matching rows untouched", async () => {
    const rows = [
      {
        id: "cmp_1",
        name: "Launch",
        status: "active" as const,
        targetDate: new Date("2026-10-20T00:00:00.000Z"),
        lineItems: [],
      },
    ];
    resolve(db.campaign.findMany, rows);

    expect(await getBrandCampaigns("brand_1")).toBe(rows);
  });
});

describe("getBrandCampaignDetail", () => {
  it("scopes to the brand organization and campaignId, filters to active/completed, ignores archivedAt, and never selects creator amounts, platform fees, deliverable status, or raw clickCount", async () => {
    const result = await getBrandCampaignDetail({
      organizationId: "org_1",
      campaignId: "cmp_1",
    });

    expect(result).toBeNull();
    expect(db.campaign.findFirst).toHaveBeenCalledWith({
      where: {
        id: "cmp_1",
        brand: { organizationId: "org_1" },
        status: { in: ["active", "completed"] },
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
    expect(db.trackedLinkDailyClicks.findMany).not.toHaveBeenCalled();
  });

  it("queries filtered daily click rows from activatedAt to today for an active campaign", async () => {
    const today = new Date("2026-11-11T15:00:00.000Z");
    const campaign = {
      id: "cmp_1",
      name: "Vectorbase 2.0 launch",
      status: "active" as const,
      currency: "EUR",
      targetDate: new Date("2026-10-25T00:00:00.000Z"),
      activatedAt: new Date("2026-10-20T15:30:00.000Z"),
      completedAt: null,
      invoices: [
        {
          id: "inv_1",
          stripeInvoiceStatus: "open",
          stripeInvoiceAmountDue: 1850000,
          stripeInvoiceDueDate: new Date("2026-11-07T00:00:00.000Z"),
          stripeInvoiceHostedUrl: "https://invoice.stripe.com/i/test",
          stripeInvoiceCurrency: "eur",
          currency: "EUR",
        },
      ],
      lineItems: [
        {
          id: "li_1",
          creator: { organization: { name: "Priya Raman" } },
          deliverable: {
            id: "del_1",
            description: "Make a launch video",
            publishedUrl: "https://youtube.com/watch?v=1",
            publishedAt: new Date("2026-10-27T00:00:00.000Z"),
            channel: { platform: "youtube" as const },
            trackedLink: {
              id: "tl_1",
              destinationUrl: "https://vectorbase.dev/launch",
              filteredClickCount: 1284,
            },
          },
        },
        {
          id: "li_2",
          creator: { organization: { name: "Elena Costa" } },
          deliverable: {
            id: "del_2",
            description: "",
            publishedUrl: "https://linkedin.com/posts/1",
            publishedAt: new Date("2026-11-05T00:00:00.000Z"),
            channel: { platform: "linkedin" as const },
            trackedLink: null,
          },
        },
        {
          id: "li_3",
          creator: { organization: { name: "Jonas Weber" } },
          deliverable: {
            id: "del_3",
            description: "Write a newsletter issue",
            publishedUrl: "https://jonas.substack.com/p/1",
            publishedAt: new Date("2026-10-30T00:00:00.000Z"),
            channel: { platform: "substack" as const },
            trackedLink: {
              id: "tl_2",
              destinationUrl: "https://vectorbase.dev/docs",
              filteredClickCount: 846,
            },
          },
        },
      ],
    };
    const dailyClicks = [
      {
        trackedLinkId: "tl_1",
        day: new Date("2026-10-27T00:00:00.000Z"),
        filteredClickCount: 380,
      },
    ];
    resolve(db.campaign.findFirst, campaign);
    resolve(db.trackedLinkDailyClicks.findMany, dailyClicks);

    const detail = await getBrandCampaignDetail({
      organizationId: "org_1",
      campaignId: "cmp_1",
      today,
    });

    expect(db.trackedLinkDailyClicks.findMany).toHaveBeenCalledWith({
      where: {
        trackedLinkId: { in: ["tl_1", "tl_2"] },
        day: {
          gte: new Date("2026-10-20T00:00:00.000Z"),
          lte: new Date("2026-11-11T00:00:00.000Z"),
        },
      },
      select: {
        trackedLinkId: true,
        day: true,
        filteredClickCount: true,
      },
      orderBy: { day: "asc" },
    });
    expect(detail).toEqual({ campaign, dailyClicks });
  });

  it("skips the daily clicks query when the campaign has no tracked links", async () => {
    resolve(db.campaign.findFirst, {
      id: "cmp_1",
      name: "Untracked campaign",
      status: "active" as const,
      currency: "EUR",
      targetDate: new Date("2026-10-25T00:00:00.000Z"),
      activatedAt: new Date("2026-10-20T00:00:00.000Z"),
      completedAt: null,
      invoices: [],
      lineItems: [
        {
          id: "li_1",
          creator: { organization: { name: "Elena Costa" } },
          deliverable: {
            id: "del_1",
            description: "",
            publishedUrl: null,
            publishedAt: null,
            channel: null,
            trackedLink: null,
          },
        },
      ],
    });

    const detail = await getBrandCampaignDetail({
      organizationId: "org_1",
      campaignId: "cmp_1",
      today: new Date("2026-11-11T00:00:00.000Z"),
    });

    expect(detail?.dailyClicks).toEqual([]);
    expect(db.trackedLinkDailyClicks.findMany).not.toHaveBeenCalled();
  });

  it("skips the daily clicks query when the campaign has no activatedAt", async () => {
    resolve(db.campaign.findFirst, {
      id: "cmp_1",
      name: "Legacy campaign",
      status: "completed" as const,
      currency: "EUR",
      targetDate: null,
      activatedAt: null,
      completedAt: new Date("2026-10-30T00:00:00.000Z"),
      invoices: [],
      lineItems: [
        {
          id: "li_1",
          creator: { organization: { name: "Priya Raman" } },
          deliverable: {
            id: "del_1",
            description: "",
            publishedUrl: null,
            publishedAt: null,
            channel: null,
            trackedLink: {
              id: "tl_1",
              destinationUrl: "https://brand.test",
              filteredClickCount: 100,
            },
          },
        },
      ],
    });

    const detail = await getBrandCampaignDetail({
      organizationId: "org_1",
      campaignId: "cmp_1",
      today: new Date("2026-11-11T00:00:00.000Z"),
    });

    expect(detail?.dailyClicks).toEqual([]);
    expect(db.trackedLinkDailyClicks.findMany).not.toHaveBeenCalled();
  });
});
