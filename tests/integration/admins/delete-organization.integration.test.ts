import { describe, expect, it } from "vitest";
import { adminDeleteOrganizationAction } from "@/features/admins/actions/admin-delete-organization";
import { canDeleteOrganization } from "@/features/admins/db";
import { setActor } from "@/test/actor";
import type { CampaignStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../helpers/db";
import {
  seedBrand,
  seedCampaign,
  seedCreator,
  setCampaignStatus,
} from "../../helpers/seed";

const MISSING_ID = "000000000000000000000000";

async function campaignsFor(
  brandId: string,
  creatorId: string,
  statuses: CampaignStatus[],
) {
  for (const status of statuses) {
    const campaign = await seedCampaign(brandId, [{ creatorId }]);
    await setCampaignStatus(campaign.campaignId, status);
  }
}

async function invoicesFor(brandId: string, count: number) {
  for (let index = 0; index < count; index += 1) {
    const creator = await seedCreator();
    const campaign = await seedCampaign(brandId, [
      { creatorId: creator.creatorId },
    ]);
    await prisma.invoice.create({
      data: {
        stripeInvoiceId: `in_${campaign.campaignId}`,
        brandId,
        campaignId: campaign.campaignId,
        stripeInvoiceStatus: "void",
      },
    });
  }
}

async function payoutsFor(creatorId: string, count: number) {
  for (let index = 0; index < count; index += 1) {
    const brand = await seedBrand();
    const campaign = await seedCampaign(brand.brandId, [{ creatorId }]);
    await prisma.payout.create({
      data: {
        campaignId: campaign.campaignId,
        lineItemId: campaign.lineItemIds[0],
      },
    });
  }
}

async function organizationExists(id: string) {
  return (await prisma.organization.count({ where: { id } })) === 1;
}

async function refusal(organizationId: string) {
  const result = await adminDeleteOrganizationAction({ id: organizationId });
  expect(await organizationExists(organizationId)).toBe(true);
  return result?.serverError;
}

describe("adminDeleteOrganizationAction", () => {
  describe("a brand", () => {
    it("is refused while it has active or completed campaigns", async () => {
      const brand = await seedBrand();
      const creator = await seedCreator();
      await campaignsFor(brand.brandId, creator.creatorId, [
        "active",
        "completed",
        "draft",
      ]);

      expect(await refusal(brand.organizationId)).toBe(
        "Cannot delete organization: Has 2 active/completed campaigns",
      );
    });

    it("names a single active campaign in the singular", async () => {
      const brand = await seedBrand();
      const creator = await seedCreator();
      await campaignsFor(brand.brandId, creator.creatorId, ["active"]);

      expect(await refusal(brand.organizationId)).toBe(
        "Cannot delete organization: Has 1 active/completed campaign",
      );
    });

    it("is refused while it has any invoice, whatever its status", async () => {
      const brand = await seedBrand();
      await invoicesFor(brand.brandId, 1);

      expect(await refusal(brand.organizationId)).toBe(
        "Cannot delete organization: Has 1 invoice",
      );
    });

    it("counts its invoices in the plural", async () => {
      const brand = await seedBrand();
      await invoicesFor(brand.brandId, 2);

      expect(await refusal(brand.organizationId)).toBe(
        "Cannot delete organization: Has 2 invoices",
      );
    });

    it("is deleted with its draft and cancelled campaigns", async () => {
      const brand = await seedBrand();
      const other = await seedBrand();
      const creator = await seedCreator();
      await campaignsFor(brand.brandId, creator.creatorId, [
        "draft",
        "cancelled",
      ]);
      await campaignsFor(other.brandId, creator.creatorId, ["draft"]);
      await invoicesFor(other.brandId, 1);

      const result = await adminDeleteOrganizationAction({
        id: brand.organizationId,
      });

      expect(result).toEqual({ data: { type: "brand" } });
      expect(await organizationExists(brand.organizationId)).toBe(false);
      expect(await prisma.brand.count({ where: { id: brand.brandId } })).toBe(
        0,
      );
      expect(
        await prisma.campaign.count({ where: { brandId: brand.brandId } }),
      ).toBe(0);
      expect(
        await prisma.campaign.count({ where: { brandId: other.brandId } }),
      ).toBe(2);
      expect(await organizationExists(other.organizationId)).toBe(true);
    });
  });

  describe("a creator", () => {
    it("is refused while it works on active or completed campaigns", async () => {
      const brand = await seedBrand();
      const creator = await seedCreator();
      await campaignsFor(brand.brandId, creator.creatorId, [
        "completed",
        "cancelled",
      ]);

      expect(await refusal(creator.organizationId)).toBe(
        "Cannot delete organization: Has 1 active/completed campaign as creator",
      );
    });

    it("counts its active campaigns in the plural", async () => {
      const brand = await seedBrand();
      const creator = await seedCreator();
      await campaignsFor(brand.brandId, creator.creatorId, [
        "active",
        "active",
      ]);

      expect(await refusal(creator.organizationId)).toBe(
        "Cannot delete organization: Has 2 active/completed campaigns as creator",
      );
    });

    it("is refused while it has any payout", async () => {
      const creator = await seedCreator();
      await payoutsFor(creator.creatorId, 1);

      expect(await refusal(creator.organizationId)).toBe(
        "Cannot delete organization: Has 1 payout",
      );
    });

    it("counts its payouts in the plural", async () => {
      const creator = await seedCreator();
      await payoutsFor(creator.creatorId, 2);

      expect(await refusal(creator.organizationId)).toBe(
        "Cannot delete organization: Has 2 payouts",
      );
    });

    it("is deleted when it has no campaign work and no payouts", async () => {
      const creator = await seedCreator();
      const other = await seedCreator();
      await payoutsFor(other.creatorId, 1);
      const brand = await seedBrand();
      await campaignsFor(brand.brandId, other.creatorId, ["active"]);
      expect(await canDeleteOrganization(creator.organizationId)).toEqual({
        success: true,
        message: "Safe to delete",
      });

      const result = await adminDeleteOrganizationAction({
        id: creator.organizationId,
      });

      expect(result).toEqual({ data: { type: "creator" } });
      expect(await organizationExists(creator.organizationId)).toBe(false);
      expect(
        await prisma.creator.count({ where: { id: creator.creatorId } }),
      ).toBe(0);
      expect(await organizationExists(other.organizationId)).toBe(true);
    });
  });

  describe("an organization that is both a brand and a creator", () => {
    async function brandAndCreator() {
      const brand = await seedBrand();
      const creator = await prisma.creator.create({
        data: { organizationId: brand.organizationId, taxCountry: "DE" },
      });
      return { ...brand, creatorId: creator.id };
    }

    it("reports the brand blocker first", async () => {
      const org = await brandAndCreator();
      await invoicesFor(org.brandId, 1);
      await payoutsFor(org.creatorId, 1);

      expect(await refusal(org.organizationId)).toBe(
        "Cannot delete organization: Has 1 invoice",
      );
    });

    it("checks the creator side once the brand side is clear", async () => {
      const org = await brandAndCreator();
      await payoutsFor(org.creatorId, 1);

      expect(await refusal(org.organizationId)).toBe(
        "Cannot delete organization: Has 1 payout",
      );
    });

    it("deletes the brand, the creator and the organization", async () => {
      const org = await brandAndCreator();

      const result = await adminDeleteOrganizationAction({
        id: org.organizationId,
      });

      expect(result).toEqual({ data: { type: "brand" } });
      expect(await organizationExists(org.organizationId)).toBe(false);
      expect(await prisma.brand.count({ where: { id: org.brandId } })).toBe(0);
      expect(await prisma.creator.count({ where: { id: org.creatorId } })).toBe(
        0,
      );
    });
  });

  it("deletes a bare organization and reports no type", async () => {
    const organization = await prisma.organization.create({
      data: { name: "Bare", slug: "bare", createdAt: new Date() },
    });

    const result = await adminDeleteOrganizationAction({
      id: organization.id,
    });

    expect(result).toEqual({ data: { type: null } });
    expect(await organizationExists(organization.id)).toBe(false);
  });

  it("rejects an unknown organization", async () => {
    const result = await adminDeleteOrganizationAction({ id: MISSING_ID });

    expect(result).toEqual({ serverError: "Organization not found" });
  });

  it("rejects a missing id", async () => {
    const result = await adminDeleteOrganizationAction({} as never);

    expect(result).toHaveProperty("validationErrors");
  });

  it("refuses non-admins", async () => {
    const brand = await seedBrand();
    setActor({ role: "user" });

    const result = await adminDeleteOrganizationAction({
      id: brand.organizationId,
    });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(await organizationExists(brand.organizationId)).toBe(true);
  });
});
