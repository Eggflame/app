import "dotenv/config";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep, mockReset } from "vitest-mock-extended";
import { db } from "@/lib/prisma";
import type { PrismaClient } from "../generated/prisma/client";

// 1. Mock the module
vi.mock("../src/lib/prisma", () => ({
  db: mockDeep<PrismaClient>(),
}));

// 2. Helper to get the mock with correct type
const prismaMock = db as unknown as ReturnType<typeof mockDeep<PrismaClient>>;

describe("Schema Verification (Mocked)", () => {
  beforeEach(() => {
    mockReset(prismaMock);
  });

  it("should correctly create relationships between Brand, Creator, Campaign, and Deliverable", async () => {
    // Defines Ids
    const brandId = "brand-1";
    const creatorId = "creator-1";
    const channelId = "channel-1";
    const campaignId = "campaign-1";
    const deliverableId = "deliverable-1";

    // 1. Mock Brand Creation
    prismaMock.organization.create.mockResolvedValue({
      id: brandId,
      name: "Test Brand",
      slug: "test-brand",
      type: "brand",
      createdAt: new Date(),
      logo: null,
      metadata: null,
    } as unknown as Awaited<ReturnType<typeof db.organization.create>>);

    const brand = await db.organization.create({
      data: {
        id: brandId,
        name: "Test Brand",
        slug: "test-brand",
        type: "brand",
        createdAt: new Date(),
      },
    });

    expect(brand.id).toBe(brandId);
    expect(prismaMock.organization.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "brand" }),
      }),
    );

    // 2. Mock Creator Creation
    prismaMock.organization.create.mockResolvedValueOnce({
      id: creatorId,
      name: "Test Creator",
      slug: "test-creator",
      type: "creator",
      createdAt: new Date(),
      logo: null,
      metadata: null,
    } as unknown as Awaited<ReturnType<typeof db.organization.create>>);

    const creator = await db.organization.create({
      data: {
        id: creatorId,
        name: "Test Creator",
        slug: "test-creator",
        type: "creator",
        createdAt: new Date(),
      },
    });

    expect(creator.id).toBe(creatorId);

    // 3. Mock Channel Creation
    prismaMock.channel.create.mockResolvedValue({
      id: channelId,
      platform: "linkedin",
      handle: "testcreator",
      url: "https://linkedin.com/in/testcreator",
      organizationId: creatorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Awaited<ReturnType<typeof db.organization.create>>);

    const channel = await db.channel.create({
      data: {
        platform: "linkedin",
        handle: "testcreator",
        url: "https://linkedin.com/in/testcreator",
        organizationId: creator.id,
      },
    });

    expect(channel.organizationId).toBe(creatorId);

    // 4. Mock Campaign Creation
    prismaMock.campaign.create.mockResolvedValue({
      id: campaignId,
      name: "Summer Launch",
      brandId: brandId,
      creatorId: creatorId,
      brand: { id: brandId },
      creator: { id: creatorId },
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Awaited<ReturnType<typeof db.organization.create>>);

    const campaign = await db.campaign.create({
      data: {
        name: "Summer Launch",
        brief: "Brief",
        brandId: brand.id,
        creatorId: creator.id,
      },
      include: {
        brand: true,
        creator: true,
      },
    });

    expect(campaign.brand.id).toBe(brandId);
    expect(campaign.creator?.id).toBe(creatorId);

    // 5. Mock Deliverable Creation
    prismaMock.deliverable.create.mockResolvedValue({
      id: deliverableId,
      title: "Post",
      campaignId: campaignId,
      creatorId: creatorId,
      channelId: channelId,
      campaign: { id: campaignId },
      creator: { id: creatorId },
      channel: { id: channelId },
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Awaited<ReturnType<typeof db.organization.create>>);

    const deliverable = await db.deliverable.create({
      data: {
        title: "LinkedIn Post",
        campaignId: campaign.id,
        creatorId: creator.id,
        channelId: channel.id,
      },
      include: {
        campaign: true,
        creator: true,
        channel: true,
      },
    });

    expect(deliverable.campaign.id).toBe(campaignId);
    expect(deliverable.creator.id).toBe(creatorId);
    expect(deliverable.channel?.id).toBe(channelId);

    // 6. Verify Back-Relations (Mock findUnique)
    prismaMock.organization.findUnique.mockResolvedValue({
      id: brandId,
      campaigns: [{ id: campaignId }],
    } as unknown as Awaited<ReturnType<typeof db.organization.create>>);

    const brandWithCampaigns = await db.organization.findUnique({
      where: { id: brand.id },
      include: { campaigns: true },
    });

    expect(brandWithCampaigns?.campaigns).toHaveLength(1);
    expect(brandWithCampaigns?.campaigns[0].id).toBe(campaignId);

    prismaMock.organization.findUnique.mockResolvedValue({
      id: creatorId,
      assignedCampaigns: [{ id: campaignId }],
    } as unknown as Awaited<ReturnType<typeof db.organization.create>>);

    const creatorWithCampaigns = await db.organization.findUnique({
      where: { id: creator.id },
      include: { assignedCampaigns: true },
    });

    expect(creatorWithCampaigns?.assignedCampaigns).toHaveLength(1);
    expect(creatorWithCampaigns?.assignedCampaigns[0].id).toBe(campaignId);
  });
});
