import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  UpdateCampaignInput,
} from "@/features/campaigns/schemas/campaigns";
import type {
  CreateDeliverableInput,
  DeliverableSchemaOptions,
  UpdateDeliverableInput,
} from "@/features/campaigns/schemas/deliverables";
import { db } from "@/lib/prisma";

// ── Campaign queries ────────────────────────────────────────

export const getCampaigns = async () => {
  return await db.campaign.findMany();
};

export const getCampaignsByOrganization = async (
  organizationId: string,
  options: CampaignSchemaOptions,
) => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });
  if (!organization) throw new Error("Organization not found");

  return await db.campaign.findMany({
    where: {
      brandId: organization.type === "brand" ? organizationId : undefined,
      creatorId: organization.type === "creator" ? organizationId : undefined,
    },
    include: {
      brand: options.expand?.includes("brand"),
      creator: options.expand?.includes("creator"),
    },
    take: options.pageSize,
    cursor: options.cursor ? { id: options.cursor } : undefined,
    ...(options.sort &&
      options.order && {
        orderBy: { [options.sort]: options.order },
      }),
  });
};

export const getCampaignById = async (
  id: string,
  organizationId: string,
  options?: Pick<CampaignSchemaOptions, "expand">,
) => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });
  if (!organization) throw new Error("Organization not found");

  return await db.campaign.findFirst({
    where: {
      id,
      ...(organization.type === "brand"
        ? { brandId: organizationId }
        : { creatorId: organizationId }),
    },
    include: {
      brand: options?.expand?.includes("brand") ?? false,
      creator: options?.expand?.includes("creator") ?? false,
    },
  });
};

export const countCampaigns = async () => {
  return await db.campaign.count();
};

export const getRecentCampaigns = async (take: number = 5) => {
  return await db.campaign.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      name: true,
      status: true,
      createdAt: true,
      brand: { select: { name: true } },
    },
  });
};

export const getAllCampaignsWithRelations = async (searchQuery?: string) => {
  return await db.campaign.findMany({
    ...(searchQuery?.trim()
      ? {
          where: {
            name: { contains: searchQuery, mode: "insensitive" as const },
          },
        }
      : {}),
    include: { brand: true, creator: true },
    orderBy: { createdAt: "desc" },
  });
};

export const getAdminCampaignById = async (id: string) => {
  return await db.campaign.findUnique({ where: { id } });
};

export const createCampaign = async (
  organizationId: string,
  data: CreateCampaignInput,
) => {
  return await db.campaign.create({
    data: {
      name: data.name,
      brief: data.brief,
      budget: data.budget,
      startDate: data.startDate,
      endDate: data.endDate,
      status: data.status ?? "draft",
      brandId: organizationId,
      creatorId: data.creatorId,
    },
    include: { brand: true, creator: true },
  });
};

export const updateCampaign = async (
  id: string,
  organizationId: string,
  data: UpdateCampaignInput,
) => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });
  if (!organization) throw new Error("Organization not found");

  const existing = await db.campaign.findFirst({
    where: {
      id,
      ...(organization.type === "brand"
        ? { brandId: organizationId }
        : { creatorId: organizationId }),
    },
  });
  if (!existing) return null;

  return await db.campaign.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.brief !== undefined && { brief: data.brief }),
      ...(data.budget !== undefined && { budget: data.budget }),
      ...(data.startDate !== undefined && { startDate: data.startDate }),
      ...(data.endDate !== undefined && { endDate: data.endDate }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.creatorId !== undefined && { creatorId: data.creatorId }),
    },
    include: { brand: true, creator: true },
  });
};

export const deleteCampaign = async (id: string, organizationId: string) => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });
  if (!organization) throw new Error("Organization not found");

  const existing = await db.campaign.findFirst({
    where: {
      id,
      ...(organization.type === "brand"
        ? { brandId: organizationId }
        : { creatorId: organizationId }),
    },
  });
  if (!existing) return null;

  await db.campaign.delete({ where: { id } });
  return existing;
};

export const deleteCampaignsByOrganizationId = async (
  organizationId: string,
) => {
  return await db.campaign.deleteMany({
    where: {
      OR: [{ brandId: organizationId }, { creatorId: organizationId }],
    },
  });
};

// ── Deliverable queries ─────────────────────────────────────

export const getDeliverablesByOrganization = async (
  organizationId: string,
  options: DeliverableSchemaOptions,
) => {
  return await db.deliverable.findMany({
    where: { creatorId: organizationId },
    include: {
      campaign: options.expand?.includes("campaign") ?? false,
      creator: options.expand?.includes("creator") ?? false,
      channel: options.expand?.includes("channel") ?? false,
    },
    take: options.pageSize,
    cursor: options.cursor ? { id: options.cursor } : undefined,
    ...(options.sort &&
      options.order && {
        orderBy: { [options.sort]: options.order },
      }),
  });
};

export const getDeliverableById = async (
  id: string,
  organizationId: string,
  options?: Pick<DeliverableSchemaOptions, "expand">,
) => {
  return await db.deliverable.findFirst({
    where: { id, creatorId: organizationId },
    include: {
      campaign: options?.expand?.includes("campaign") ?? false,
      creator: options?.expand?.includes("creator") ?? false,
      channel: options?.expand?.includes("channel") ?? false,
    },
  });
};

export const countDeliverables = async () => {
  return await db.deliverable.count();
};

export const createDeliverable = async (
  organizationId: string,
  data: CreateDeliverableInput,
) => {
  return await db.deliverable.create({
    data: {
      title: data.title,
      description: data.description,
      status: data.status ?? "pending",
      dueDate: data.dueDate,
      amount: data.amount,
      campaignId: data.campaignId,
      creatorId: organizationId,
      channelId: data.channelId,
    },
    include: { campaign: true, creator: true, channel: true },
  });
};

export const updateDeliverable = async (
  id: string,
  organizationId: string,
  data: UpdateDeliverableInput,
) => {
  const existing = await db.deliverable.findFirst({
    where: { id, creatorId: organizationId },
  });
  if (!existing) return null;

  return await db.deliverable.update({
    where: { id },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.dueDate !== undefined && { dueDate: data.dueDate }),
      ...(data.amount !== undefined && { amount: data.amount }),
      ...(data.campaignId !== undefined && { campaignId: data.campaignId }),
      ...(data.channelId !== undefined && { channelId: data.channelId }),
    },
    include: { campaign: true, creator: true, channel: true },
  });
};

export const deleteDeliverable = async (id: string, organizationId: string) => {
  const existing = await db.deliverable.findFirst({
    where: { id, creatorId: organizationId },
  });
  if (!existing) return null;

  await db.deliverable.delete({ where: { id } });
  return existing;
};
