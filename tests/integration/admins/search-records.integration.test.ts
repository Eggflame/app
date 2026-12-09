import { describe, expect, it } from "vitest";
import { adminSearchRecordsAction } from "@/features/admins/actions/admin-search-records";
import { setActor } from "@/test/actor";
import { prisma } from "../../helpers/db";
import { seedBrand, seedCampaign, seedCreator } from "../../helpers/seed";

async function invoice(
  brandId: string,
  campaignId: string,
  stripeInvoiceNumber: string | null,
  createdAt: Date,
) {
  return await prisma.invoice.create({
    data: {
      stripeInvoiceId: `in_${campaignId}_${stripeInvoiceNumber}`,
      brandId,
      campaignId,
      stripeInvoiceNumber,
      createdAt,
    },
  });
}

describe("adminSearchRecordsAction", () => {
  it("finds brands, creators, campaigns and invoices by name, ignoring case", async () => {
    const brand = await seedBrand({ name: "Vectorbase" });
    const creator = await seedCreator({ name: "VECTORBASE Studio" });
    const unrelated = await seedBrand({ name: "Acme" });
    await seedCreator({ name: "Sam Rivera" });
    const launch = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: launch.campaignId },
      data: { name: "Vectorbase 2.0 launch", createdAt: new Date(1_000) },
    });
    const newer = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: newer.campaignId },
      data: { name: "vectorbase 3.0", createdAt: new Date(2_000) },
    });
    const other = await seedCampaign(unrelated.brandId, [
      { creatorId: creator.creatorId },
    ]);
    const draft = await invoice(
      brand.brandId,
      launch.campaignId,
      null,
      new Date(1_000),
    );
    const numbered = await invoice(
      unrelated.brandId,
      other.campaignId,
      "VECTORBASE-0001",
      new Date(2_000),
    );

    const acmeLaunch = await seedCampaign(unrelated.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await invoice(
      unrelated.brandId,
      acmeLaunch.campaignId,
      "ACME-1",
      new Date(),
    );

    const result = await adminSearchRecordsAction({ query: " vectorbase " });

    expect(result?.data).toEqual({
      brands: [
        {
          href: `/admin/brands/${brand.organizationId}`,
          label: "Vectorbase",
          detail: null,
        },
      ],
      creators: [
        {
          href: `/admin/creators/${creator.organizationId}`,
          label: "VECTORBASE Studio",
          detail: null,
        },
      ],
      campaigns: [
        {
          href: `/admin/campaigns/${newer.campaignId}`,
          label: "vectorbase 3.0",
          detail: "Vectorbase",
        },
        {
          href: `/admin/campaigns/${launch.campaignId}`,
          label: "Vectorbase 2.0 launch",
          detail: "Vectorbase",
        },
      ],
      invoices: [
        {
          href: `/admin/invoices/${numbered.id}`,
          label: other.name,
          detail: "VECTORBASE-0001",
        },
        {
          href: `/admin/invoices/${draft.id}`,
          label: "Vectorbase 2.0 launch",
          detail: "Draft",
        },
      ],
    });
  });

  it("returns at most five hits per group, newest campaigns first", async () => {
    const brand = await seedBrand({ name: "Orbit" });
    const creator = await seedCreator();
    const ids: string[] = [];
    for (let index = 0; index < 6; index += 1) {
      const campaign = await seedCampaign(brand.brandId, [
        { creatorId: creator.creatorId },
      ]);
      await prisma.campaign.update({
        where: { id: campaign.campaignId },
        data: { name: `Orbit ${index}`, createdAt: new Date(index * 1_000) },
      });
      ids.push(campaign.campaignId);
    }
    for (let index = 0; index < 5; index += 1) {
      await seedBrand({ name: `Orbit brand ${index}` });
    }

    const result = await adminSearchRecordsAction({ query: "orbit" });

    expect(result?.data?.brands).toHaveLength(5);
    expect(result?.data?.campaigns.map((hit) => hit.href)).toEqual(
      ids
        .slice(1)
        .reverse()
        .map((id) => `/admin/campaigns/${id}`),
    );
  });

  it("rejects a query shorter than two characters", async () => {
    const result = await adminSearchRecordsAction({ query: " v " });

    expect(result?.validationErrors).toBeDefined();
  });

  it("refuses non-admins", async () => {
    await seedBrand({ name: "Vectorbase" });
    setActor({ role: "user" });

    const result = await adminSearchRecordsAction({ query: "vectorbase" });

    expect(result).toEqual({ serverError: "Unauthorized" });
  });
});
