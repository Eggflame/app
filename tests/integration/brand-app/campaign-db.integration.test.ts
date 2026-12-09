import { describe, expect, it } from "vitest";
import {
  getBrandCampaignDetail,
  getBrandCampaigns,
} from "@/features/brand-app/campaign/db";
import { seedBrand, seedChannel, seedCreator } from "../../helpers/seed";
import { at, campaignOf, dailyClicks, invoiceOf, lineItemOf } from "./scenario";

async function twoBrands() {
  const brand = await seedBrand({ name: "Northwind Labs" });
  const other = await seedBrand({ name: "Contoso Goods" });
  const amy = await seedCreator({ name: "Amy Example" });
  const zed = await seedCreator({ name: "Zed Example" });
  return { brand, other, amy, zed };
}

describe("getBrandCampaigns", () => {
  it("lists the brand's active and completed campaigns, archived ones too, newest first", async () => {
    const { brand, other, amy, zed } = await twoBrands();
    const one = await campaignOf(brand.brandId, {
      name: "One",
      status: "active",
      targetDate: at("2026-11-01T00:00:00.000Z"),
      createdAt: at("2026-09-03T00:00:00.000Z"),
    });
    const second = await lineItemOf(one, {
      creatorId: zed.creatorId,
      createdAt: at("2026-09-05T00:00:00.000Z"),
      publishedUrl: "https://post.example.test/zed",
      link: { clickCount: 10, filteredClickCount: 8 },
    });
    const first = await lineItemOf(one, {
      creatorId: amy.creatorId,
      createdAt: at("2026-09-04T00:00:00.000Z"),
    });
    const two = await campaignOf(brand.brandId, {
      name: "Two",
      status: "completed",
      createdAt: at("2026-09-04T00:00:00.000Z"),
    });
    const archived = await campaignOf(brand.brandId, {
      name: "Archived",
      status: "completed",
      createdAt: at("2026-09-02T00:00:00.000Z"),
      archivedAt: at("2026-10-01T00:00:00.000Z"),
    });
    for (const status of ["draft", "cancelled"] as const) {
      await campaignOf(brand.brandId, {
        name: status,
        status,
        createdAt: at("2026-09-06T00:00:00.000Z"),
      });
    }
    await campaignOf(other.brandId, {
      name: "Other brand",
      status: "active",
      createdAt: at("2026-09-07T00:00:00.000Z"),
    });

    expect(await getBrandCampaigns(brand.organizationId)).toEqual([
      {
        id: two,
        name: "Two",
        status: "completed",
        targetDate: null,
        lineItems: [],
      },
      {
        id: one,
        name: "One",
        status: "active",
        targetDate: at("2026-11-01T00:00:00.000Z"),
        lineItems: [
          {
            id: first.lineItemId,
            creator: { organization: { name: "Amy Example" } },
            deliverable: { publishedUrl: null },
          },
          {
            id: second.lineItemId,
            creator: { organization: { name: "Zed Example" } },
            deliverable: { publishedUrl: "https://post.example.test/zed" },
          },
        ],
      },
      {
        id: archived,
        name: "Archived",
        status: "completed",
        targetDate: null,
        lineItems: [],
      },
    ]);
  });
});

describe("getBrandCampaignDetail", () => {
  const today = at("2026-11-11T15:00:00.000Z");

  it("returns the campaign, its latest visible invoice and its filtered daily clicks from activation to today", async () => {
    const { brand, amy, zed } = await twoBrands();
    const channel = await seedChannel(amy.creatorId, { platform: "youtube" });
    const launch = await campaignOf(brand.brandId, {
      name: "Launch",
      status: "active",
      targetDate: at("2026-10-25T00:00:00.000Z"),
      activatedAt: at("2026-10-20T15:30:00.000Z"),
    });
    const newsletter = await lineItemOf(launch, {
      creatorId: zed.creatorId,
      createdAt: at("2026-09-03T00:00:00.000Z"),
      description: "Write a newsletter issue",
    });
    const video = await lineItemOf(launch, {
      creatorId: amy.creatorId,
      createdAt: at("2026-09-02T00:00:00.000Z"),
      description: "Make a launch video",
      channelId: channel.channelId,
      publishedUrl: "https://video.example.test/amy",
      publishedAt: at("2026-10-27T00:00:00.000Z"),
      deadline: at("2026-10-28T00:00:00.000Z"),
      link: { clickCount: 2_000, filteredClickCount: 1_284 },
    });
    await invoiceOf(brand.brandId, launch, {
      status: "paid",
      number: "OLD",
      createdAt: at("2026-10-01T00:00:00.000Z"),
    });
    const open = await invoiceOf(brand.brandId, launch, {
      status: "open",
      number: "CURRENT",
      amountDue: 1_850_000,
      dueDate: at("2026-11-20T00:00:00.000Z"),
      createdAt: at("2026-10-05T00:00:00.000Z"),
    });
    for (const [status, day] of [
      ["void", "2026-10-10"],
      ["draft", "2026-10-12"],
      [null, "2026-10-13"],
    ] as const) {
      await invoiceOf(brand.brandId, launch, {
        status,
        createdAt: at(`${day}T00:00:00.000Z`),
      });
    }
    const linkId = video.linkId ?? "";
    await dailyClicks(linkId, "2026-11-11T00:00:00.000Z", 42);
    await dailyClicks(linkId, "2026-10-19T00:00:00.000Z", 1);
    await dailyClicks(linkId, "2026-10-20T00:00:00.000Z", 380);
    await dailyClicks(linkId, "2026-11-12T00:00:00.000Z", 2);
    const sibling = await campaignOf(brand.brandId, {
      name: "Sibling",
      status: "active",
    });
    const siblingLink = await lineItemOf(sibling, {
      creatorId: amy.creatorId,
      createdAt: at("2026-09-01T00:00:00.000Z"),
      link: { clickCount: 1, filteredClickCount: 1 },
    });
    await dailyClicks(siblingLink.linkId ?? "", "2026-10-25T00:00:00.000Z", 7);

    expect(
      await getBrandCampaignDetail({
        organizationId: brand.organizationId,
        campaignId: launch,
        today,
      }),
    ).toEqual({
      campaign: {
        id: launch,
        name: "Launch",
        status: "active",
        currency: "EUR",
        targetDate: at("2026-10-25T00:00:00.000Z"),
        activatedAt: at("2026-10-20T15:30:00.000Z"),
        completedAt: null,
        invoices: [
          {
            id: open,
            stripeInvoiceStatus: "open",
            stripeInvoiceAmountDue: 1_850_000,
            stripeInvoiceDueDate: at("2026-11-20T00:00:00.000Z"),
            stripeInvoiceHostedUrl: "https://invoice.example.test/CURRENT",
            stripeInvoiceCurrency: "eur",
            stripeInvoiceNumber: "CURRENT",
            currency: "EUR",
          },
        ],
        lineItems: [
          {
            id: video.lineItemId,
            creator: { organization: { name: "Amy Example" } },
            deliverable: {
              id: video.deliverableId,
              description: "Make a launch video",
              publishedUrl: "https://video.example.test/amy",
              publishedAt: at("2026-10-27T00:00:00.000Z"),
              deadline: at("2026-10-28T00:00:00.000Z"),
              status: "pending",
              channel: { platform: "youtube" },
              trackedLink: {
                id: linkId,
                destinationUrl: "https://shop.example.test/launch",
                filteredClickCount: 1_284,
              },
            },
          },
          {
            id: newsletter.lineItemId,
            creator: { organization: { name: "Zed Example" } },
            deliverable: {
              id: newsletter.deliverableId,
              description: "Write a newsletter issue",
              publishedUrl: null,
              publishedAt: null,
              deadline: null,
              status: "pending",
              channel: null,
              trackedLink: null,
            },
          },
        ],
      },
      dailyClicks: [
        {
          trackedLinkId: linkId,
          day: at("2026-10-20T00:00:00.000Z"),
          filteredClickCount: 380,
        },
        {
          trackedLinkId: linkId,
          day: at("2026-11-11T00:00:00.000Z"),
          filteredClickCount: 42,
        },
      ],
    });
  });

  it.each(["paid", "uncollectible"])(
    "shows a %s invoice as the latest visible one over a newer void one",
    async (status) => {
      const { brand } = await twoBrands();
      const launch = await campaignOf(brand.brandId, {
        name: "Launch",
        status: "active",
      });
      const visible = await invoiceOf(brand.brandId, launch, {
        status,
        createdAt: at("2026-10-01T00:00:00.000Z"),
      });
      await invoiceOf(brand.brandId, launch, {
        status: "void",
        createdAt: at("2026-10-05T00:00:00.000Z"),
      });

      const detail = await getBrandCampaignDetail({
        organizationId: brand.organizationId,
        campaignId: launch,
        today,
      });

      expect(detail?.campaign.invoices).toEqual([
        expect.objectContaining({ id: visible, stripeInvoiceStatus: status }),
      ]);
    },
  );

  it("counts the clicks of a completed campaign up to its completion day", async () => {
    const { brand, amy } = await twoBrands();
    const done = await campaignOf(brand.brandId, {
      name: "Done",
      status: "completed",
      activatedAt: at("2026-10-01T08:00:00.000Z"),
      completedAt: at("2026-10-05T18:00:00.000Z"),
    });
    const { linkId } = await lineItemOf(done, {
      creatorId: amy.creatorId,
      createdAt: at("2026-09-01T00:00:00.000Z"),
      link: { clickCount: 1, filteredClickCount: 1 },
    });
    await dailyClicks(linkId ?? "", "2026-10-05T00:00:00.000Z", 4);
    await dailyClicks(linkId ?? "", "2026-10-06T00:00:00.000Z", 9);

    const detail = await getBrandCampaignDetail({
      organizationId: brand.organizationId,
      campaignId: done,
      today,
    });

    expect(detail?.dailyClicks).toEqual([
      {
        trackedLinkId: linkId,
        day: at("2026-10-05T00:00:00.000Z"),
        filteredClickCount: 4,
      },
    ]);
  });

  it("has no daily clicks for a campaign that was never activated", async () => {
    const { brand, amy } = await twoBrands();
    const legacy = await campaignOf(brand.brandId, {
      name: "Legacy",
      status: "completed",
      activatedAt: null,
      completedAt: at("2026-10-30T00:00:00.000Z"),
    });
    const { linkId } = await lineItemOf(legacy, {
      creatorId: amy.creatorId,
      createdAt: at("2026-09-01T00:00:00.000Z"),
      link: { clickCount: 100, filteredClickCount: 100 },
    });
    await dailyClicks(linkId ?? "", "2026-10-20T00:00:00.000Z", 100);

    const detail = await getBrandCampaignDetail({
      organizationId: brand.organizationId,
      campaignId: legacy,
      today,
    });

    expect(detail?.campaign.id).toBe(legacy);
    expect(detail?.dailyClicks).toEqual([]);
  });

  it("has no daily clicks for a campaign without tracked links", async () => {
    const { brand, amy } = await twoBrands();
    const untracked = await campaignOf(brand.brandId, {
      name: "Untracked",
      status: "active",
      activatedAt: at("2026-10-20T00:00:00.000Z"),
    });
    await lineItemOf(untracked, {
      creatorId: amy.creatorId,
      createdAt: at("2026-09-01T00:00:00.000Z"),
    });

    const detail = await getBrandCampaignDetail({
      organizationId: brand.organizationId,
      campaignId: untracked,
      today,
    });

    expect(detail?.campaign.id).toBe(untracked);
    expect(detail?.dailyClicks).toEqual([]);
  });

  it("hides another brand's campaign", async () => {
    const { brand, other } = await twoBrands();
    const theirs = await campaignOf(other.brandId, {
      name: "Theirs",
      status: "active",
    });

    expect(
      await getBrandCampaignDetail({
        organizationId: brand.organizationId,
        campaignId: theirs,
        today,
      }),
    ).toBeNull();
    expect(
      (
        await getBrandCampaignDetail({
          organizationId: other.organizationId,
          campaignId: theirs,
          today,
        })
      )?.campaign.id,
    ).toBe(theirs);
  });

  it.each(["draft", "cancelled"] as const)(
    "hides a %s campaign",
    async (status) => {
      const { brand } = await twoBrands();
      const hidden = await campaignOf(brand.brandId, { name: status, status });

      expect(
        await getBrandCampaignDetail({
          organizationId: brand.organizationId,
          campaignId: hidden,
          today,
        }),
      ).toBeNull();
    },
  );

  it("returns null for an unknown campaign", async () => {
    const { brand } = await twoBrands();

    expect(
      await getBrandCampaignDetail({
        organizationId: brand.organizationId,
        campaignId: "000000000000000000000000",
        today,
      }),
    ).toBeNull();
  });
});
