import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  getBrandActiveCampaignNav,
  getBrandActiveCampaignsForHome,
  getBrandBillingSettings,
  getBrandDailyClicksForLinks,
  getBrandForMember,
  getBrandInvoices,
  getBrandLatestPosts,
  getBrandTeamMembers,
  getBrandUnpaidInvoiceCount,
  getBrandUnpaidInvoices,
} from "./db";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getBrandForMember", () => {
  it("scopes by member userId and activeOrganizationId", async () => {
    resolve(db.brand.findFirst, null);

    await getBrandForMember("usr_1", "org_brand");

    expect(db.brand.findFirst).toHaveBeenCalledWith({
      where: {
        organization: { members: { some: { userId: "usr_1" } } },
        organizationId: "org_brand",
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
  });

  it("omits organizationId filter when activeOrganizationId is absent", async () => {
    resolve(db.brand.findFirst, null);

    await getBrandForMember("usr_1", null);

    expect(db.brand.findFirst).toHaveBeenCalledWith({
      where: {
        organization: { members: { some: { userId: "usr_1" } } },
      },
      select: expect.any(Object),
    });
  });
});

describe("getBrandActiveCampaignNav", () => {
  it("filters on organizationId and active status, ignoring archivedAt", async () => {
    resolve(db.campaign.findMany, []);

    await getBrandActiveCampaignNav("org_brand");

    expect(db.campaign.findMany).toHaveBeenCalledWith({
      where: {
        brand: { organizationId: "org_brand" },
        status: "active",
      },
      select: {
        id: true,
        name: true,
      },
      orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }],
    });
  });
});

describe("getBrandUnpaidInvoiceCount", () => {
  it("counts open invoices scoped to organizationId", async () => {
    resolve(db.invoice.count, 1);

    const count = await getBrandUnpaidInvoiceCount("org_brand");

    expect(count).toBe(1);
    expect(db.invoice.count).toHaveBeenCalledWith({
      where: {
        brand: { organizationId: "org_brand" },
        stripeInvoiceStatus: "open",
      },
    });
  });
});

describe("getBrandUnpaidInvoices", () => {
  it("queries open invoices without selecting creator amounts or fees", async () => {
    resolve(db.invoice.findMany, []);

    await getBrandUnpaidInvoices("org_brand");

    expect(db.invoice.findMany).toHaveBeenCalledWith({
      where: {
        brand: { organizationId: "org_brand" },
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
  });
});

describe("getBrandActiveCampaignsForHome", () => {
  it("selects only brand-safe fields (no amounts, no fees, no raw clickCount) and ignores archivedAt", async () => {
    resolve(db.campaign.findMany, []);

    await getBrandActiveCampaignsForHome("org_brand");

    expect(db.campaign.findMany).toHaveBeenCalledWith({
      where: {
        brand: { organizationId: "org_brand" },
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
  });
});

describe("getBrandDailyClicksForLinks", () => {
  it("returns empty without querying when there are no link ids", async () => {
    const rows = await getBrandDailyClicksForLinks(
      "org_brand",
      [],
      new Date("2026-10-01T00:00:00.000Z"),
      new Date("2026-11-01T00:00:00.000Z"),
    );

    expect(rows).toEqual([]);
    expect(db.trackedLinkDailyClicks.findMany).not.toHaveBeenCalled();
  });

  it("scopes to organizationId and visible campaign statuses and selects filteredClickCount only", async () => {
    resolve(db.trackedLinkDailyClicks.findMany, []);
    const from = new Date("2026-10-20T00:00:00.000Z");
    const to = new Date("2026-11-30T00:00:00.000Z");

    await getBrandDailyClicksForLinks(
      "org_brand",
      ["lnk_1", "lnk_2"],
      from,
      to,
    );

    expect(db.trackedLinkDailyClicks.findMany).toHaveBeenCalledWith({
      where: {
        trackedLinkId: { in: ["lnk_1", "lnk_2"] },
        trackedLink: {
          deliverable: {
            lineItem: {
              campaign: {
                brand: { organizationId: "org_brand" },
                status: { in: ["active", "completed"] },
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
  });
});

describe("getBrandLatestPosts", () => {
  it("queries published deliverables in active/completed campaigns with filtered clicks only", async () => {
    resolve(db.deliverable.findMany, []);

    await getBrandLatestPosts("org_brand");

    expect(db.deliverable.findMany).toHaveBeenCalledWith({
      where: {
        publishedUrl: { not: null },
        lineItem: {
          campaign: {
            brand: { organizationId: "org_brand" },
            status: { in: ["active", "completed"] },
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
      take: 5,
    });
  });
});

describe("getBrandInvoices", () => {
  it("returns only open, paid, and uncollectible invoices newest first", async () => {
    resolve(db.invoice.findMany, []);

    await getBrandInvoices("org_brand");

    expect(db.invoice.findMany).toHaveBeenCalledWith({
      where: {
        brand: { organizationId: "org_brand" },
        stripeInvoiceStatus: { in: ["open", "paid", "uncollectible"] },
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
  });
});

describe("getBrandBillingSettings", () => {
  it("selects billing details and read-only terms for the organization", async () => {
    resolve(db.brand.findUnique, null);

    await getBrandBillingSettings("org_brand");

    expect(db.brand.findUnique).toHaveBeenCalledWith({
      where: { organizationId: "org_brand" },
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
  });
});

describe("getBrandTeamMembers", () => {
  it("lists organization members with credential account presence for pending state", async () => {
    resolve(db.member.findMany, []);

    await getBrandTeamMembers("org_brand");

    expect(db.member.findMany).toHaveBeenCalledWith({
      where: { organizationId: "org_brand" },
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
  });
});
