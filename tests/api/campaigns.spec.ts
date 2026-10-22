import { expect, test } from "@playwright/test";
import type { CampaignStatus } from "../../generated/prisma/enums";
import { bearer, createApiKey, impersonate } from "../helpers/api-keys";
import { type SessionCookie, signInAsAdmin } from "../helpers/auth";
import { prisma } from "../helpers/db";
import {
  type SeededBrand,
  seedBrand,
  seedCampaign,
  seedOrganizationMember,
} from "../helpers/seed";

let adminCookies: SessionCookie[];

test.beforeAll(async () => {
  adminCookies = await signInAsAdmin();
});

async function seedCampaignWithStatus(
  brandId: string,
  status: CampaignStatus,
): Promise<string> {
  const { campaignId } = await seedCampaign(brandId, [], {
    brief: "## Brief\n\nShip it.",
  });
  await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      status,
      activatedAt: status === "draft" ? null : new Date(),
      completedAt: status === "completed" ? new Date() : null,
    },
  });
  return campaignId;
}

async function brandKey(brand: SeededBrand): Promise<string> {
  const owner = await seedOrganizationMember(brand.organizationId, "owner");
  const cookies = await impersonate(adminCookies, owner.userId);
  const { key } = await createApiKey(cookies, brand.organizationId);
  return key;
}

test.describe("GET /api/v0/campaigns", () => {
  test("lists only the brand's own non-draft campaigns", async ({
    request,
  }) => {
    const brand = await seedBrand();
    const otherBrand = await seedBrand();
    const visible = [
      await seedCampaignWithStatus(brand.brandId, "active"),
      await seedCampaignWithStatus(brand.brandId, "completed"),
      await seedCampaignWithStatus(brand.brandId, "cancelled"),
    ];
    await seedCampaignWithStatus(brand.brandId, "draft");
    await seedCampaignWithStatus(otherBrand.brandId, "active");
    const key = await brandKey(brand);

    const response = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    const body = await response.json();

    expect(response.status()).toBe(200);
    expect(body.nextCursor).toBeNull();
    expect(body.data.map((campaign: { id: string }) => campaign.id)).toEqual(
      [...visible].reverse(),
    );
    for (const campaign of body.data) {
      expect(Object.keys(campaign).sort()).toEqual([
        "activatedAt",
        "brand",
        "brief",
        "completedAt",
        "createdAt",
        "currency",
        "id",
        "name",
        "status",
      ]);
      expect(campaign.brand).toEqual({ id: brand.brandId, name: brand.name });
      expect(campaign.brief).toBe("## Brief\n\nShip it.");
    }
  });

  test("returns every campaign exactly once across pages", async ({
    request,
  }) => {
    const brand = await seedBrand();
    const seeded: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      seeded.push(await seedCampaignWithStatus(brand.brandId, "active"));
    }
    await seedCampaignWithStatus(brand.brandId, "draft");
    const key = await brandKey(brand);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const query: string = cursor
        ? `?pageSize=2&cursor=${cursor}`
        : "?pageSize=2";
      const response = await request.get(`/api/v0/campaigns${query}`, {
        headers: bearer(key),
      });
      expect(response.status()).toBe(200);
      const body: { data: { id: string }[]; nextCursor: string | null } =
        await response.json();
      seen.push(...body.data.map((campaign) => campaign.id));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor);

    expect(pages).toBe(3);
    expect(seen).toHaveLength(5);
    expect(new Set(seen)).toEqual(new Set(seeded));
  });

  test("rejects an invalid page size with 422", async ({ request }) => {
    const key = await brandKey(await seedBrand());

    for (const pageSize of ["0", "101", "ten"]) {
      const response = await request.get(
        `/api/v0/campaigns?pageSize=${pageSize}`,
        { headers: bearer(key) },
      );

      expect(response.status()).toBe(422);
      expect(await response.json()).toMatchObject({
        ok: false,
        message: "Validation failed",
        details: { fieldErrors: { pageSize: expect.any(Array) } },
      });
    }
  });

  test("appears in the OpenAPI document with its schema and an example", async ({
    request,
  }) => {
    const doc = await (await request.get("/api/v0/openapi")).json();
    const operation = doc.paths["/api/v0/campaigns"]?.get;

    expect(operation.operationId).toBe("listCampaigns");
    expect(operation.parameters.map((p: { name: string }) => p.name)).toEqual([
      "cursor",
      "pageSize",
    ]);
    expect(
      operation.responses["200"].content["application/json"].schema,
    ).toEqual({ $ref: "#/components/schemas/CampaignList" });
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["401", "422", "429"]),
    );
    expect(doc.components.schemas.Campaign.example).toMatchObject({
      status: "active",
      brand: expect.any(Object),
    });
  });
});
