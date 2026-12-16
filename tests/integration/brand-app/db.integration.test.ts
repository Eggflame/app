import { describe, expect, it } from "vitest";
import {
  getBrandActiveCampaignNav,
  getBrandActiveCampaignsForHome,
  getBrandBillingSettings,
  getBrandDailyClicksForLinks,
  getBrandInvoices,
  getBrandLatestPosts,
  getBrandUnpaidInvoiceCount,
  getBrandUnpaidInvoices,
} from "@/features/brand-app/db";
import { prisma } from "../../helpers/db";
import { seedBrand, seedChannel, seedCreator } from "../../helpers/seed";
import { at, campaignOf, dailyClicks, invoiceOf, lineItemOf } from "./scenario";

async function twoBrands() {
  const brand = await seedBrand({ name: "Northwind Labs" });
  const other = await seedBrand({ name: "Contoso Goods" });
  return { brand, other };
}

describe("getBrandActiveCampaignNav", () => {
  it("lists the brand's active campaigns, archived ones too, by target date then creation", async () => {
    const { brand, other } = await twoBrands();
    const late = await campaignOf(brand.brandId, {
      name: "Late",
      status: "active",
      targetDate: at("2026-12-01T00:00:00.000Z"),
      createdAt: at("2026-09-02T00:00:00.000Z"),
    });
    const early = await campaignOf(brand.brandId, {
      name: "Early",
      status: "active",
      targetDate: at("2026-11-01T00:00:00.000Z"),
      createdAt: at("2026-09-05T00:00:00.000Z"),
    });
    const lateFirst = await campaignOf(brand.brandId, {
      name: "Late first",
      status: "active",
      targetDate: at("2026-12-01T00:00:00.000Z"),
      createdAt: at("2026-09-01T00:00:00.000Z"),
    });
    const archived = await campaignOf(brand.brandId, {
      name: "Archived",
      status: "active",
      targetDate: at("2026-11-15T00:00:00.000Z"),
      archivedAt: at("2026-10-01T00:00:00.000Z"),
    });
    for (const status of ["draft", "completed", "cancelled"] as const) {
      await campaignOf(brand.brandId, {
        name: status,
        status,
        targetDate: at("2026-10-01T00:00:00.000Z"),
      });
    }
    await campaignOf(other.brandId, {
      name: "Other brand",
      status: "active",
      targetDate: at("2026-10-01T00:00:00.000Z"),
    });

    expect(await getBrandActiveCampaignNav(brand.organizationId)).toEqual([
      { id: early, name: "Early" },
      { id: archived, name: "Archived" },
      { id: lateFirst, name: "Late first" },
      { id: late, name: "Late" },
    ]);
  });
});

async function invoiceBook() {
  const { brand, other } = await twoBrands();
  const campaignId = await campaignOf(brand.brandId, {
    name: "Launch",
    status: "active",
  });
  const otherCampaignId = await campaignOf(other.brandId, {
    name: "Other launch",
    status: "active",
  });
  const seeds = [
    ["A-1", "open", "2026-11-20", "2026-10-01", "2026-10-01"],
    ["A-2", "open", "2026-11-10", "2026-10-05", "2026-10-05"],
    ["A-3", "open", "2026-11-20", "2026-10-10", "2026-10-10"],
    ["A-4", "paid", "2026-10-30", "2026-10-10", "2026-10-11"],
    ["A-5", "uncollectible", "2026-10-01", "2026-09-01", "2026-10-15"],
    ["A-6", "void", "2026-11-30", "2026-10-20", "2026-10-20"],
    ["A-7", "draft", null, null, "2026-10-21"],
    ["A-8", null, null, null, "2026-10-22"],
  ] as const;
  const rows = new Map<string, unknown>();
  for (const [number, status, due, finalized, created] of seeds) {
    const id = await invoiceOf(brand.brandId, campaignId, {
      number,
      status,
      amountDue: 1_000 + rows.size,
      dueDate: due ? at(`${due}T00:00:00.000Z`) : null,
      finalizedAt: finalized ? at(`${finalized}T00:00:00.000Z`) : null,
      createdAt: at(`${created}T00:00:00.000Z`),
    });
    rows.set(number, {
      id,
      currency: "EUR",
      stripeInvoiceNumber: number,
      stripeInvoiceStatus: status,
      stripeInvoiceAmountDue: 1_000 + rows.size,
      stripeInvoiceDueDate: due ? at(`${due}T00:00:00.000Z`) : null,
      stripeInvoiceFinalizedAt: finalized
        ? at(`${finalized}T00:00:00.000Z`)
        : null,
      stripeInvoiceHostedUrl: `https://invoice.example.test/${number}`,
      campaign: { id: campaignId, name: "Launch" },
    });
  }
  for (const status of ["open", "paid"]) {
    await invoiceOf(other.brandId, otherCampaignId, {
      number: `B-${status}`,
      status,
      dueDate: at("2026-09-01T00:00:00.000Z"),
      finalizedAt: at("2026-12-01T00:00:00.000Z"),
    });
  }
  return { brand, row: (number: string) => rows.get(number) };
}

describe("getBrandUnpaidInvoiceCount", () => {
  it("counts only the brand's open invoices", async () => {
    const { brand } = await invoiceBook();

    expect(await getBrandUnpaidInvoiceCount(brand.organizationId)).toBe(3);
  });
});

describe("getBrandUnpaidInvoices", () => {
  it("lists the brand's open invoices by due date, then the newest finalized first", async () => {
    const { brand, row } = await invoiceBook();

    expect(await getBrandUnpaidInvoices(brand.organizationId)).toEqual([
      row("A-2"),
      row("A-3"),
      row("A-1"),
    ]);
  });
});

describe("getBrandInvoices", () => {
  it("lists the brand's open, paid and uncollectible invoices, newest finalized first", async () => {
    const { brand, row } = await invoiceBook();

    expect(await getBrandInvoices(brand.organizationId)).toEqual([
      row("A-4"),
      row("A-3"),
      row("A-2"),
      row("A-1"),
      row("A-5"),
    ]);
  });
});

describe("getBrandActiveCampaignsForHome", () => {
  it("returns the brand's active campaigns with their creators and filtered clicks only", async () => {
    const { brand, other } = await twoBrands();
    const amy = await seedCreator({ name: "Amy Example" });
    const zed = await seedCreator({ name: "Zed Example" });
    const spring = await campaignOf(brand.brandId, {
      name: "Spring",
      status: "active",
      targetDate: at("2026-11-01T00:00:00.000Z"),
      activatedAt: at("2026-10-02T09:00:00.000Z"),
    });
    const posted = await lineItemOf(spring, {
      creatorId: zed.creatorId,
      createdAt: at("2026-09-03T00:00:00.000Z"),
      publishedUrl: "https://video.example.test/zed",
      deadline: at("2026-11-05T00:00:00.000Z"),
      link: { clickCount: 50, filteredClickCount: 40 },
    });
    const pending = await lineItemOf(spring, {
      creatorId: amy.creatorId,
      createdAt: at("2026-09-02T00:00:00.000Z"),
    });
    const summer = await campaignOf(brand.brandId, {
      name: "Summer",
      status: "active",
      targetDate: at("2026-12-01T00:00:00.000Z"),
      activatedAt: at("2026-10-03T00:00:00.000Z"),
    });
    const archived = await campaignOf(brand.brandId, {
      name: "Archived",
      status: "active",
      targetDate: at("2026-11-15T00:00:00.000Z"),
      activatedAt: at("2026-10-04T00:00:00.000Z"),
      archivedAt: at("2026-10-05T00:00:00.000Z"),
    });
    for (const status of ["draft", "completed", "cancelled"] as const) {
      const hidden = await campaignOf(brand.brandId, {
        name: status,
        status,
        targetDate: at("2026-10-01T00:00:00.000Z"),
      });
      await lineItemOf(hidden, {
        creatorId: amy.creatorId,
        createdAt: at("2026-09-01T00:00:00.000Z"),
      });
    }
    await campaignOf(other.brandId, {
      name: "Other brand",
      status: "active",
      targetDate: at("2026-10-01T00:00:00.000Z"),
    });

    expect(await getBrandActiveCampaignsForHome(brand.organizationId)).toEqual([
      {
        id: spring,
        name: "Spring",
        targetDate: at("2026-11-01T00:00:00.000Z"),
        activatedAt: at("2026-10-02T09:00:00.000Z"),
        lineItems: [
          {
            creator: {
              id: amy.creatorId,
              organization: { name: "Amy Example" },
            },
            deliverable: {
              id: pending.deliverableId,
              publishedUrl: null,
              deadline: null,
              trackedLink: null,
            },
          },
          {
            creator: {
              id: zed.creatorId,
              organization: { name: "Zed Example" },
            },
            deliverable: {
              id: posted.deliverableId,
              publishedUrl: "https://video.example.test/zed",
              deadline: at("2026-11-05T00:00:00.000Z"),
              trackedLink: { id: posted.linkId, filteredClickCount: 40 },
            },
          },
        ],
      },
      {
        id: archived,
        name: "Archived",
        targetDate: at("2026-11-15T00:00:00.000Z"),
        activatedAt: at("2026-10-04T00:00:00.000Z"),
        lineItems: [],
      },
      {
        id: summer,
        name: "Summer",
        targetDate: at("2026-12-01T00:00:00.000Z"),
        activatedAt: at("2026-10-03T00:00:00.000Z"),
        lineItems: [],
      },
    ]);
  });
});

describe("getBrandDailyClicksForLinks", () => {
  const from = at("2026-10-10T00:00:00.000Z");
  const to = at("2026-10-20T00:00:00.000Z");

  async function linkIn(
    brandId: string,
    status: "active" | "completed" | "draft" | "cancelled",
  ) {
    const creator = await seedCreator();
    const campaignId = await campaignOf(brandId, { name: status, status });
    const { linkId } = await lineItemOf(campaignId, {
      creatorId: creator.creatorId,
      createdAt: at("2026-09-01T00:00:00.000Z"),
      link: { clickCount: 1, filteredClickCount: 1 },
    });
    return linkId ?? "";
  }

  it("returns the filtered daily clicks of the brand's visible links within the period, by day", async () => {
    const { brand, other } = await twoBrands();
    const active = await linkIn(brand.brandId, "active");
    const completed = await linkIn(brand.brandId, "completed");
    const draft = await linkIn(brand.brandId, "draft");
    const cancelled = await linkIn(brand.brandId, "cancelled");
    const notAsked = await linkIn(brand.brandId, "active");
    const othersActive = await linkIn(other.brandId, "active");
    await dailyClicks(active, "2026-10-09T00:00:00.000Z", 1);
    await dailyClicks(active, "2026-10-10T00:00:00.000Z", 5);
    await dailyClicks(active, "2026-10-15T00:00:00.000Z", 7);
    await dailyClicks(active, "2026-10-20T00:00:00.000Z", 9);
    await dailyClicks(active, "2026-10-21T00:00:00.000Z", 11);
    await dailyClicks(completed, "2026-10-12T00:00:00.000Z", 3);
    for (const link of [draft, cancelled, notAsked, othersActive]) {
      await dailyClicks(link, "2026-10-14T00:00:00.000Z", 13);
    }

    const rows = await getBrandDailyClicksForLinks(
      brand.organizationId,
      [active, completed, draft, cancelled, othersActive],
      from,
      to,
    );

    expect(rows).toEqual([
      {
        trackedLinkId: active,
        day: at("2026-10-10T00:00:00.000Z"),
        filteredClickCount: 5,
      },
      {
        trackedLinkId: completed,
        day: at("2026-10-12T00:00:00.000Z"),
        filteredClickCount: 3,
      },
      {
        trackedLinkId: active,
        day: at("2026-10-15T00:00:00.000Z"),
        filteredClickCount: 7,
      },
      {
        trackedLinkId: active,
        day: at("2026-10-20T00:00:00.000Z"),
        filteredClickCount: 9,
      },
    ]);
  });

  it("returns nothing for another brand's links", async () => {
    const { brand, other } = await twoBrands();
    const othersActive = await linkIn(other.brandId, "active");
    await dailyClicks(othersActive, "2026-10-14T00:00:00.000Z", 13);

    expect(
      await getBrandDailyClicksForLinks(
        brand.organizationId,
        [othersActive],
        from,
        to,
      ),
    ).toEqual([]);
    expect(
      await getBrandDailyClicksForLinks(
        other.organizationId,
        [othersActive],
        from,
        to,
      ),
    ).toHaveLength(1);
  });

  it("returns nothing for no links", async () => {
    const { brand } = await twoBrands();
    const active = await linkIn(brand.brandId, "active");
    await dailyClicks(active, "2026-10-14T00:00:00.000Z", 13);

    expect(
      await getBrandDailyClicksForLinks(brand.organizationId, [], from, to),
    ).toEqual([]);
  });
});

describe("getBrandLatestPosts", () => {
  async function posts() {
    const { brand, other } = await twoBrands();
    const creator = await seedCreator({ name: "Amy Example" });
    const channel = await seedChannel(creator.creatorId, {
      platform: "youtube",
    });
    const active = await campaignOf(brand.brandId, {
      name: "Active",
      status: "active",
    });
    const completed = await campaignOf(brand.brandId, {
      name: "Completed",
      status: "completed",
    });
    const post = async (
      campaignId: string,
      publishedAt: string,
      createdAt: string,
      extra: Partial<Parameters<typeof lineItemOf>[1]> = {},
    ) =>
      await lineItemOf(campaignId, {
        creatorId: creator.creatorId,
        createdAt: at(createdAt),
        publishedUrl: `https://post.example.test/${publishedAt}/${createdAt}`,
        publishedAt: at(publishedAt),
        ...extra,
      });
    const p1 = await post(
      active,
      "2026-10-01T00:00:00.000Z",
      "2026-09-01T00:00:00.000Z",
    );
    const p2 = await post(
      active,
      "2026-10-05T00:00:00.000Z",
      "2026-09-02T00:00:00.000Z",
    );
    const p3 = await post(
      completed,
      "2026-10-03T00:00:00.000Z",
      "2026-09-03T00:00:00.000Z",
    );
    const p4 = await post(
      completed,
      "2026-10-07T00:00:00.000Z",
      "2026-09-04T00:00:00.000Z",
      {
        channelId: channel.channelId,
        link: { clickCount: 90, filteredClickCount: 60 },
      },
    );
    const p5 = await post(
      active,
      "2026-10-05T00:00:00.000Z",
      "2026-09-05T00:00:00.000Z",
    );
    await post(active, "2026-09-20T00:00:00.000Z", "2026-09-06T00:00:00.000Z");
    await post(active, "2026-10-30T00:00:00.000Z", "2026-09-07T00:00:00.000Z", {
      publishedUrl: null,
    });
    for (const status of ["draft", "cancelled"] as const) {
      const hidden = await campaignOf(brand.brandId, { name: status, status });
      await post(
        hidden,
        "2026-10-30T00:00:00.000Z",
        "2026-09-08T00:00:00.000Z",
      );
    }
    const othersCampaign = await campaignOf(other.brandId, {
      name: "Other",
      status: "active",
    });
    await post(
      othersCampaign,
      "2026-10-30T00:00:00.000Z",
      "2026-09-09T00:00:00.000Z",
    );

    const row = async (
      seeded: Awaited<ReturnType<typeof post>>,
      campaign: { id: string; name: string },
      extra: Record<string, unknown> = {},
    ) => {
      const deliverable = await prisma.deliverable.findUniqueOrThrow({
        where: { id: seeded.deliverableId },
      });
      return {
        id: seeded.deliverableId,
        publishedUrl: deliverable.publishedUrl,
        publishedAt: deliverable.publishedAt,
        channel: null,
        trackedLink: null,
        lineItem: {
          creator: { organization: { name: "Amy Example" } },
          campaign,
        },
        ...extra,
      };
    };
    const activeRef = { id: active, name: "Active" };
    const completedRef = { id: completed, name: "Completed" };
    return {
      brand,
      expected: [
        await row(p4, completedRef, {
          channel: { platform: "youtube" },
          trackedLink: { filteredClickCount: 60 },
        }),
        await row(p5, activeRef),
        await row(p2, activeRef),
        await row(p3, completedRef),
        await row(p1, activeRef),
      ],
    };
  }

  it("returns the brand's five newest published posts in active and completed campaigns", async () => {
    const { brand, expected } = await posts();

    expect(await getBrandLatestPosts(brand.organizationId)).toEqual(expected);
  });

  it("returns as many posts as asked", async () => {
    const { brand, expected } = await posts();

    expect(await getBrandLatestPosts(brand.organizationId, 2)).toEqual(
      expected.slice(0, 2),
    );
  });
});

describe("getBrandBillingSettings", () => {
  it("returns the brand's billing details and read-only terms", async () => {
    const brand = await seedBrand({
      billingEmail: "billing@northwind.example.test",
      currency: "USD",
      paymentTerms: 45,
      taxId: "DE123456789",
      billingAddress: {
        line1: "1 Main St",
        line2: null,
        city: "Berlin",
        state: null,
        postalCode: "10115",
        country: "DE",
      },
    });
    await prisma.brand.update({
      where: { id: brand.brandId },
      data: {
        taxIdType: "eu_vat",
        stripeCustomerId: "cus_hidden",
        invoiceRecipients: ["finance@northwind.example.test"],
      },
    });
    await seedBrand({ name: "Contoso Goods" });

    expect(await getBrandBillingSettings(brand.organizationId)).toEqual({
      id: brand.brandId,
      billingEmail: "billing@northwind.example.test",
      billingAddress: {
        line1: "1 Main St",
        line2: null,
        city: "Berlin",
        state: null,
        postalCode: "10115",
        country: "DE",
      },
      taxId: "DE123456789",
      taxIdType: "eu_vat",
      currency: "USD",
      paymentTerms: 45,
      invoiceRecipients: ["finance@northwind.example.test"],
    });
  });

  it("returns null for an organization without a brand", async () => {
    await seedBrand();

    expect(await getBrandBillingSettings("000000000000000000000000")).toBe(
      null,
    );
  });
});

describe("an organization without a brand", () => {
  it("has no campaigns, invoices or posts", async () => {
    await invoiceBook();
    const creator = await seedCreator();

    for (const organizationId of [
      creator.organizationId,
      "000000000000000000000000",
    ]) {
      expect(await getBrandActiveCampaignNav(organizationId)).toEqual([]);
      expect(await getBrandActiveCampaignsForHome(organizationId)).toEqual([]);
      expect(await getBrandUnpaidInvoiceCount(organizationId)).toBe(0);
      expect(await getBrandUnpaidInvoices(organizationId)).toEqual([]);
      expect(await getBrandInvoices(organizationId)).toEqual([]);
      expect(await getBrandLatestPosts(organizationId)).toEqual([]);
    }
  });
});
