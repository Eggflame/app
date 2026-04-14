import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  UpdateCampaignInput,
} from "@/features/campaigns/schemas";
import type { OrganizationType } from "@/generated/prisma/enums";
import { db } from "@/lib/prisma";

// ── Campaign queries ────────────────────────────────────────

export const getCampaigns = async () => {
  return await db.campaign.findMany({
    select: { id: true, name: true, status: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
};

export const getCampaignsByOrganization = async (
  organizationId: string,
  options: CampaignSchemaOptions & { organizationType?: OrganizationType },
) => {
  let orgType = options.organizationType;
  if (!orgType) {
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) throw new Error("Organization not found");
    orgType = organization.type;
  }

  return await db.campaign.findMany({
    where: {
      brandId: orgType === "brand" ? organizationId : undefined,
      creatorId: orgType === "creator" ? organizationId : undefined,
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
  options?: Pick<CampaignSchemaOptions, "expand"> & {
    organizationType?: OrganizationType;
  },
) => {
  let orgType = options?.organizationType;
  if (!orgType) {
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) throw new Error("Organization not found");
    orgType = organization.type;
  }

  return await db.campaign.findFirst({
    where: {
      id,
      ...(orgType === "brand"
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

export const getAdminCampaignWithRelations = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: {
      brand: true,
      creator: true,
    },
  });
};

export const createCampaign = async (
  brandId: string,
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
      brandId,
      creatorId: data.creatorId || undefined,
    },
    include: { brand: true, creator: true },
  });
};

export const updateCampaign = async (
  id: string,
  organizationId: string,
  data: UpdateCampaignInput,
  organizationType?: OrganizationType,
) => {
  let orgType = organizationType;
  if (!orgType) {
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) throw new Error("Organization not found");
    orgType = organization.type;
  }

  const existing = await db.campaign.findFirst({
    where: {
      id,
      ...(orgType === "brand"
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
      ...(data.creatorId !== undefined && { creatorId: data.creatorId }),
    },
    include: { brand: true, creator: true },
  });
};

export const deleteCampaign = async (
  id: string,
  organizationId: string,
  organizationType?: OrganizationType,
) => {
  let orgType = organizationType;
  if (!orgType) {
    const organization = await db.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) throw new Error("Organization not found");
    orgType = organization.type;
  }

  const existing = await db.campaign.findFirst({
    where: {
      id,
      ...(orgType === "brand"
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

// ── Creator dashboard queries ───────────────────────────────

export const getCreatorDashboardStats = async (creatorId: string) => {
  const activeCampaigns = await db.campaign.count({
    where: { creatorId, status: "active" },
  });

  return { activeCampaigns };
};
