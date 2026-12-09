import { describe, expect, it } from "vitest";
import {
  findCampaign,
  listCampaigns,
  listInvoices,
  listPayouts,
} from "@/api/db";
import { prisma } from "../../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  setCampaignStatus,
} from "../../helpers/seed";

const PAGE = { pageSize: 100 };

async function brandWithCampaigns() {
  const brand = await seedBrand();
  const creator = await seedCreator();
  const other = await seedCreator();
  const byStatus = async (
    status: "draft" | "active" | "completed" | "cancelled",
  ) => {
    const campaign = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
      { creatorId: other.creatorId },
    ]);
    await setCampaignStatus(campaign.campaignId, status);
    return campaign;
  };
  return {
    brand,
    creator,
    other,
    draft: await byStatus("draft"),
    active: await byStatus("active"),
    completed: await byStatus("completed"),
    cancelled: await byStatus("cancelled"),
  };
}

const ids = (rows: { id: string }[] | undefined | null) =>
  (rows ?? []).map((row) => row.id).sort();

describe("listCampaigns", () => {
  it("lists a brand's non-draft campaigns and no other brand's", async () => {
    const book = await brandWithCampaigns();
    const otherBrand = await seedBrand();
    const foreign = await seedCampaign(otherBrand.brandId, [
      { creatorId: book.creator.creatorId },
    ]);
    await setCampaignStatus(foreign.campaignId, "active");

    const { data } = await listCampaigns({
      organizationId: book.brand.organizationId,
      kind: "brand",
      ...PAGE,
    });

    expect(ids(data)).toEqual(
      [book.active, book.completed, book.cancelled]
        .map((c) => c.campaignId)
        .sort(),
    );
  });

  it("lists a creator's active and completed campaigns that hold its deliverable", async () => {
    const book = await brandWithCampaigns();
    const stranger = await seedCreator();
    const without = await seedCampaign(book.brand.brandId, [
      { creatorId: book.creator.creatorId },
    ]);
    await setCampaignStatus(without.campaignId, "active");
    await prisma.deliverable.delete({
      where: { lineItemId: without.lineItemIds[0] },
    });
    const notOn = await seedCampaign(book.brand.brandId, [
      { creatorId: stranger.creatorId },
    ]);
    await setCampaignStatus(notOn.campaignId, "active");

    const { data } = await listCampaigns({
      organizationId: book.creator.organizationId,
      kind: "creator",
      ...PAGE,
    });

    expect(ids(data)).toEqual(
      [book.active, book.completed].map((c) => c.campaignId).sort(),
    );
  });

  it("pages through a creator's campaigns, each campaign once", async () => {
    const book = await brandWithCampaigns();
    const extra = await seedCampaign(book.brand.brandId, [
      { creatorId: book.creator.creatorId },
    ]);
    await setCampaignStatus(extra.campaignId, "active");

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const { data, nextCursor } = await listCampaigns({
        organizationId: book.creator.organizationId,
        kind: "creator",
        pageSize: 1,
        cursor,
      });
      seen.push(...data.map((row) => row.id));
      if (!nextCursor) break;
      cursor = nextCursor;
    }

    expect(seen).toEqual(
      [book.active, book.completed, extra]
        .map((c) => c.campaignId)
        .sort()
        .reverse(),
    );
  });

  it("lists nothing for a brand organization with no campaigns", async () => {
    const brand = await seedBrand();

    const { data } = await listCampaigns({
      organizationId: brand.organizationId,
      kind: "brand",
      ...PAGE,
    });

    expect(data).toEqual([]);
  });
});

describe("findCampaign", () => {
  it("shows a brand every deliverable of its campaign", async () => {
    const book = await brandWithCampaigns();

    const campaign = await findCampaign({
      organizationId: book.brand.organizationId,
      kind: "brand",
      id: book.active.campaignId,
    });

    expect(campaign?.deliverables).toHaveLength(2);
  });

  it("shows a creator only its own deliverable of a shared campaign", async () => {
    const book = await brandWithCampaigns();
    const own = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: book.active.lineItemIds[0] },
      select: { id: true },
    });

    const campaign = await findCampaign({
      organizationId: book.creator.organizationId,
      kind: "creator",
      id: book.active.campaignId,
    });

    expect(ids(campaign?.deliverables)).toEqual([own.id]);
  });

  it("finds no campaign of another brand", async () => {
    const book = await brandWithCampaigns();
    const otherBrand = await seedBrand();

    expect(
      await findCampaign({
        organizationId: otherBrand.organizationId,
        kind: "brand",
        id: book.active.campaignId,
      }),
    ).toBeNull();
  });
});

describe("listInvoices", () => {
  it("lists a brand's non-draft invoices and no other brand's", async () => {
    const book = await brandWithCampaigns();
    const otherBrand = await seedBrand();
    const foreign = await seedCampaign(otherBrand.brandId, [
      { creatorId: book.creator.creatorId },
    ]);
    const invoice = async (
      brandId: string,
      campaignId: string,
      status: string | null,
    ) =>
      (
        await prisma.invoice.create({
          data: {
            stripeInvoiceId: `in_test_${Math.random().toString(36).slice(2)}`,
            brandId,
            campaignId,
            stripeInvoiceStatus: status,
          },
        })
      ).id;
    const open = await invoice(
      book.brand.brandId,
      book.active.campaignId,
      "open",
    );
    const paid = await invoice(
      book.brand.brandId,
      book.completed.campaignId,
      "paid",
    );
    await invoice(book.brand.brandId, book.draft.campaignId, "draft");
    await invoice(book.brand.brandId, book.draft.campaignId, null);
    await invoice(otherBrand.brandId, foreign.campaignId, "open");

    const page = await listInvoices({
      organizationId: book.brand.organizationId,
      kind: "brand",
      ...PAGE,
    });

    expect(ids(page?.data)).toEqual([open, paid].sort());
  });
});

describe("listPayouts", () => {
  it("lists a creator's payouts only, not those of another creator on the same campaign or without a line item", async () => {
    const book = await brandWithCampaigns();
    const payout = async (campaignId: string, lineItemId?: string) =>
      (
        await prisma.payout.create({
          data: { campaignId, ...(lineItemId ? { lineItemId } : {}) },
        })
      ).id;
    const own = await payout(
      book.active.campaignId,
      book.active.lineItemIds[0],
    );
    const ownCompleted = await payout(
      book.completed.campaignId,
      book.completed.lineItemIds[0],
    );
    await payout(book.active.campaignId, book.active.lineItemIds[1]);
    await payout(book.active.campaignId);

    const page = await listPayouts({
      organizationId: book.creator.organizationId,
      kind: "creator",
      ...PAGE,
    });

    expect(ids(page?.data)).toEqual([own, ownCompleted].sort());
  });

  it("lists nothing for a creator with no line items", async () => {
    const creator = await seedCreator();

    const page = await listPayouts({
      organizationId: creator.organizationId,
      kind: "creator",
      ...PAGE,
    });

    expect(page?.data).toEqual([]);
  });
});
