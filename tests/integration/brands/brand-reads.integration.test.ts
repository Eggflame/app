import { describe, expect, it } from "vitest";
import {
  getAllBrands,
  getBrandDetail,
  getBrandsForCampaignCreate,
} from "@/features/brands/db";
import { prisma } from "../../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  seedOrganizationMember,
} from "../../helpers/seed";

const NL_ADDRESS = {
  line1: "1 Main St",
  line2: null,
  city: "Amsterdam",
  state: null,
  postalCode: "1011AB",
  country: "NL",
};

describe("getAllBrands", () => {
  it("lists every brand by name with its VAT treatment", async () => {
    const zephyr = await seedBrand({ name: "Zephyr", currency: "USD" });
    await prisma.brand.update({
      where: { id: zephyr.brandId },
      data: { paymentTerms: null },
    });
    const acme = await seedBrand({
      name: "Acme",
      stripeCustomerId: "cus_acme",
      billingAddress: NL_ADDRESS,
      paymentTerms: 45,
    });

    expect(await getAllBrands()).toEqual([
      {
        id: acme.brandId,
        organizationId: acme.organizationId,
        stripeCustomerId: "cus_acme",
        currency: "EUR",
        paymentTerms: 45,
        vatTreatment: "nl_vat",
        name: "Acme",
      },
      {
        id: zephyr.brandId,
        organizationId: zephyr.organizationId,
        stripeCustomerId: null,
        currency: "USD",
        paymentTerms: null,
        vatTreatment: "none",
        name: "Zephyr",
      },
    ]);
  });
});

describe("getBrandsForCampaignCreate", () => {
  it("lists every brand by name with the fields a campaign needs", async () => {
    const zephyr = await seedBrand({ name: "Zephyr" });
    const acme = await seedBrand({
      name: "Acme",
      currency: "GBP",
      stripeCustomerId: "cus_acme",
      taxId: "GB123",
      billingAddress: NL_ADDRESS,
      paymentTerms: 45,
    });
    const slugOf = async (id: string) =>
      (await prisma.organization.findUniqueOrThrow({ where: { id } })).slug;

    const rows = await getBrandsForCampaignCreate();

    expect(rows).toEqual([
      {
        id: acme.brandId,
        organizationId: acme.organizationId,
        name: "Acme",
        slug: await slugOf(acme.organizationId),
        currency: "GBP",
        stripeCustomerId: "cus_acme",
        taxId: "GB123",
        billingAddress: NL_ADDRESS,
        paymentTerms: 45,
      },
      expect.objectContaining({ id: zephyr.brandId, name: "Zephyr" }),
    ]);
  });
});

describe("getBrandDetail", () => {
  it("is null for an unknown organization and for one without a brand", async () => {
    const creator = await seedCreator();

    expect(await getBrandDetail("000000000000000000000000")).toBeNull();
    expect(await getBrandDetail(creator.organizationId)).toBeNull();
  });

  it("returns the brand with its campaigns newest first, their creators and the members", async () => {
    const brand = await seedBrand({ name: "Acme" });
    const owner = await seedOrganizationMember(brand.organizationId, "owner");
    const creator = await seedCreator({
      name: "Ada",
      channels: [{ platform: "youtube", handle: "@ada" }],
    });
    const older = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    const newer = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await prisma.campaign.update({
      where: { id: older.campaignId },
      data: { createdAt: new Date(1_000), archivedAt: new Date(2_000) },
    });
    await prisma.campaign.update({
      where: { id: newer.campaignId },
      data: { createdAt: new Date(3_000) },
    });
    const other = await seedBrand();
    await seedCampaign(other.brandId, [{ creatorId: creator.creatorId }]);
    const channel = await prisma.channel.findFirstOrThrow({
      where: { creatorId: creator.creatorId },
    });

    const detail = await getBrandDetail(brand.organizationId);

    expect(detail).toMatchObject({
      id: brand.organizationId,
      name: "Acme",
      brand: { id: brand.brandId, currency: "EUR", invoices: [] },
      members: [
        { user: { id: owner.userId, email: owner.email, accounts: [] } },
      ],
    });
    const adaCreator = {
      creator: {
        id: creator.creatorId,
        name: "Ada",
        image: null,
        channels: [{ id: channel.id, platform: "youtube", handle: "@ada" }],
      },
    };
    expect(detail?.brand.campaigns).toEqual([
      {
        id: newer.campaignId,
        name: newer.name,
        status: "draft",
        createdAt: new Date(3_000),
        archived: false,
        lineItems: [adaCreator],
      },
      {
        id: older.campaignId,
        name: older.name,
        status: "draft",
        createdAt: new Date(1_000),
        archived: true,
        lineItems: [adaCreator],
      },
    ]);
  });
});
