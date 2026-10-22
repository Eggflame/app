import { expect, test } from "@playwright/test";
import type { CampaignStatus } from "../../generated/prisma/enums";
import { bearer, seedOrganizationApiKey } from "../helpers/api-keys";
import { type SessionCookie, signInAsAdmin } from "../helpers/auth";
import { prisma } from "../helpers/db";
import {
  type SeededCreator,
  seedBrand,
  seedCampaign,
  seedCreator,
  setCampaignStatus,
} from "../helpers/seed";

let adminCookies: SessionCookie[];

test.beforeAll(async () => {
  adminCookies = await signInAsAdmin();
});

async function seedSharedCampaign(status: CampaignStatus) {
  const brand = await seedBrand();
  const first = await seedCreator();
  const second = await seedCreator();
  const campaign = await seedCampaign(
    brand.brandId,
    [
      { creatorId: first.creatorId, description: "First" },
      { creatorId: second.creatorId, description: "Second" },
    ],
    { brief: "## Brief" },
  );
  await setCampaignStatus(campaign.campaignId, status);

  const [firstDeliverable, secondDeliverable] = await Promise.all(
    campaign.lineItemIds.map((lineItemId) =>
      prisma.deliverable.findUniqueOrThrow({
        where: { lineItemId },
        select: { id: true },
      }),
    ),
  );

  return {
    brand,
    campaign,
    first: { creator: first, deliverableId: firstDeliverable.id },
    second: { creator: second, deliverableId: secondDeliverable.id },
  };
}

function creatorKey(creator: SeededCreator): Promise<string> {
  return seedOrganizationApiKey(adminCookies, creator.organizationId);
}

const notFound = { ok: false, message: "Not found" };

test.describe("creator keys on campaigns and deliverables", () => {
  test("each creator on a shared campaign sees the campaign and only its own deliverable", async ({
    request,
  }) => {
    const shared = await seedSharedCampaign("active");

    for (const [own, other] of [
      [shared.first, shared.second],
      [shared.second, shared.first],
    ]) {
      const key = await creatorKey(own.creator);

      const list = await request.get("/api/v0/campaigns", {
        headers: bearer(key),
      });
      expect(list.status()).toBe(200);
      expect(await list.json()).toEqual({
        data: [
          expect.objectContaining({
            id: shared.campaign.campaignId,
            brand: { id: shared.brand.brandId, name: shared.brand.name },
          }),
        ],
        nextCursor: null,
      });

      const detail = await request.get(
        `/api/v0/campaigns/${shared.campaign.campaignId}`,
        { headers: bearer(key) },
      );
      const body = await detail.json();
      expect(detail.status()).toBe(200);
      expect(Object.keys(body).sort()).toEqual([
        "activatedAt",
        "brand",
        "brief",
        "completedAt",
        "createdAt",
        "currency",
        "deliverables",
        "id",
        "name",
        "status",
      ]);
      expect(body.deliverables).toEqual([
        {
          id: own.deliverableId,
          campaign: {
            id: shared.campaign.campaignId,
            name: shared.campaign.name,
          },
          creator: { id: own.creator.creatorId, name: own.creator.name },
          channel: null,
          brief: own === shared.first ? "First" : "Second",
          status: "pending",
          publishedUrl: null,
          trackedLinkUrl: null,
          clicks: null,
        },
      ]);

      const ownDeliverable = await request.get(
        `/api/v0/deliverables/${own.deliverableId}`,
        { headers: bearer(key) },
      );
      expect(ownDeliverable.status()).toBe(200);
      expect(await ownDeliverable.json()).toMatchObject({
        id: own.deliverableId,
        creator: { id: own.creator.creatorId },
      });

      const otherDeliverable = await request.get(
        `/api/v0/deliverables/${other.deliverableId}`,
        { headers: bearer(key) },
      );
      expect(otherDeliverable.status()).toBe(404);
      expect(await otherDeliverable.json()).toEqual(notFound);
    }
  });

  test("hides campaigns the creator is not on, has no deliverable on, or that are drafts", async ({
    request,
  }) => {
    const creator = await seedCreator();
    const brand = await seedBrand();
    const unrelated = await seedSharedCampaign("active");
    const draft = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    const withoutDeliverable = await seedCampaign(brand.brandId, [
      { creatorId: creator.creatorId },
    ]);
    await setCampaignStatus(withoutDeliverable.campaignId, "active");
    await prisma.deliverable.deleteMany({
      where: { lineItemId: { in: withoutDeliverable.lineItemIds } },
    });
    const draftDeliverable = await prisma.deliverable.findUniqueOrThrow({
      where: { lineItemId: draft.lineItemIds[0] },
      select: { id: true },
    });
    const key = await creatorKey(creator);

    const list = await request.get("/api/v0/campaigns", {
      headers: bearer(key),
    });
    expect(list.status()).toBe(200);
    expect(await list.json()).toEqual({ data: [], nextCursor: null });

    for (const path of [
      `/api/v0/campaigns/${unrelated.campaign.campaignId}`,
      `/api/v0/campaigns/${draft.campaignId}`,
      `/api/v0/campaigns/${withoutDeliverable.campaignId}`,
      `/api/v0/deliverables/${unrelated.first.deliverableId}`,
      `/api/v0/deliverables/${draftDeliverable.id}`,
    ]) {
      const response = await request.get(path, { headers: bearer(key) });

      expect(response.status(), path).toBe(404);
      expect(await response.json()).toEqual(notFound);
    }
  });
});
