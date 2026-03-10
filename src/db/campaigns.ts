import { db } from "@/lib/prisma";
import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  UpdateCampaignInput,
} from "@/schemas/campaigns";

export const getCampaigns = async () => {
  const campaigns = await db.campaign.findMany();
  return campaigns;
};

export const getCampaignsByOrganization = async (
  organizationId: string,
  options: CampaignSchemaOptions,
) => {
  const organization = await db.organization.findUnique({
    where: {
      id: organizationId,
    },
  });

  if (!organization) {
    throw new Error("Organization not found");
  }

  const campaigns = await db.campaign.findMany({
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
        orderBy: {
          [options.sort]: options.order,
        },
      }),
  });

  return campaigns;
};

export const getCampaignById = async (
  id: string,
  organizationId: string,
  options?: Pick<CampaignSchemaOptions, "expand">,
) => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });

  if (!organization) {
    throw new Error("Organization not found");
  }

  const campaign = await db.campaign.findFirst({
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

  return campaign;
};

export const createCampaign = async (
  organizationId: string,
  data: CreateCampaignInput,
) => {
  const campaign = await db.campaign.create({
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
    include: {
      brand: true,
      creator: true,
    },
  });

  return campaign;
};

export const updateCampaign = async (
  id: string,
  organizationId: string,
  data: UpdateCampaignInput,
) => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });

  if (!organization) {
    throw new Error("Organization not found");
  }

  // Verify ownership before updating
  const existing = await db.campaign.findFirst({
    where: {
      id,
      ...(organization.type === "brand"
        ? { brandId: organizationId }
        : { creatorId: organizationId }),
    },
  });

  if (!existing) {
    return null;
  }

  const campaign = await db.campaign.update({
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
    include: {
      brand: true,
      creator: true,
    },
  });

  return campaign;
};

export const deleteCampaign = async (id: string, organizationId: string) => {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
  });

  if (!organization) {
    throw new Error("Organization not found");
  }

  // Verify ownership before deleting
  const existing = await db.campaign.findFirst({
    where: {
      id,
      ...(organization.type === "brand"
        ? { brandId: organizationId }
        : { creatorId: organizationId }),
    },
  });

  if (!existing) {
    return null;
  }

  await db.campaign.delete({
    where: { id },
  });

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
    include: {
      brand: true,
      creator: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
};

export const getAdminCampaignById = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
  });
};
