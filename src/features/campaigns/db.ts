import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  CreateDeliverableInput,
  DeliverableSchemaOptions,
  UpdateCampaignInput,
  UpdateDeliverableInput,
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

export const getAdminCampaignWithDeliverables = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: {
      brand: true,
      creator: true,
      deliverables: {
        include: { creator: true, channel: true },
        orderBy: { createdAt: "desc" },
      },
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

// ── Deliverable queries ─────────────────────────────────────

export const getDeliverablesByOrganization = async (
  creatorId: string,
  options: DeliverableSchemaOptions,
) => {
  return await db.deliverable.findMany({
    where: { creatorId },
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
  creatorId: string,
  options?: Pick<DeliverableSchemaOptions, "expand">,
) => {
  return await db.deliverable.findFirst({
    where: { id, creatorId },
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
  creatorId: string,
  data: CreateDeliverableInput,
) => {
  return await db.deliverable.create({
    data: {
      title: data.title,
      description: data.description,
      status: data.status ?? "pending",
      dueDate: data.dueDate,
      campaignId: data.campaignId,
      creatorId,
      channelId: data.channelId,
    },
    include: { campaign: true, creator: true, channel: true },
  });
};

export const updateDeliverable = async (
  id: string,
  creatorId: string,
  data: UpdateDeliverableInput,
) => {
  const existing = await db.deliverable.findFirst({
    where: { id, creatorId },
  });
  if (!existing) return null;

  return await db.deliverable.update({
    where: { id },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.dueDate !== undefined && { dueDate: data.dueDate }),
      ...(data.campaignId !== undefined && { campaignId: data.campaignId }),
      ...(data.channelId !== undefined && { channelId: data.channelId }),
    },
    include: { campaign: true, creator: true, channel: true },
  });
};

export const deleteDeliverable = async (id: string, creatorId: string) => {
  const existing = await db.deliverable.findFirst({
    where: { id, creatorId },
  });
  if (!existing) return null;

  await db.deliverable.delete({ where: { id } });
  return existing;
};

// ── Brand dashboard queries ─────────────────────────────────

export const getCampaignsWithDeliverableStats = async (brandId: string) => {
  const campaigns = await db.campaign.findMany({
    where: {
      brandId,
      status: "active",
    },
    include: {
      creator: { select: { id: true, name: true, slug: true } },
      deliverables: {
        select: { status: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return campaigns.map((campaign) => {
    const total = campaign.deliverables.length;
    const approved = campaign.deliverables.filter(
      (d) => d.status === "approved" || d.status === "published",
    ).length;
    const pending = campaign.deliverables.filter(
      (d) =>
        d.status === "pending" ||
        d.status === "draft" ||
        d.status === "submitted" ||
        d.status === "revision",
    ).length;

    const { deliverables: _, ...rest } = campaign;
    return {
      ...rest,
      deliverableStats: { total, approved, pending },
    };
  });
};

export const getUpcomingDeliverablesByBrandId = async (
  brandId: string,
  days: number = 14,
) => {
  const now = new Date();
  const future = new Date();
  future.setDate(future.getDate() + days);

  return await db.deliverable.findMany({
    where: {
      campaign: { brandId },
      dueDate: {
        gte: now,
        lte: future,
      },
    },
    include: {
      campaign: { select: { id: true, name: true } },
    },
    orderBy: { dueDate: "asc" },
  });
};

export const getBrandDashboardStats = async (brandId: string) => {
  const [activeCampaigns, deliverablesCompleted, pendingDeliverables] =
    await Promise.all([
      db.campaign.count({
        where: { brandId, status: "active" },
      }),
      db.deliverable.count({
        where: {
          campaign: { brandId },
          status: { in: ["approved", "published"] },
        },
      }),
      db.deliverable.count({
        where: {
          campaign: { brandId },
          status: { in: ["pending", "draft", "submitted", "revision"] },
        },
      }),
    ]);

  return { activeCampaigns, deliverablesCompleted, pendingDeliverables };
};

// ── Creator dashboard queries ───────────────────────────────

export const getUpcomingDeliverablesByCreatorId = async (
  creatorId: string,
  days: number = 30,
) => {
  const now = new Date();
  const future = new Date();
  future.setDate(future.getDate() + days);

  return await db.deliverable.findMany({
    where: {
      creatorId,
      dueDate: {
        gte: now,
        lte: future,
      },
    },
    include: {
      campaign: true,
    },
    orderBy: { dueDate: "asc" },
  });
};

export const getCreatorDashboardStats = async (creatorId: string) => {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
    999,
  );

  const [
    activeCampaigns,
    deliverablesDueThisMonth,
    totalDeliverables,
    completedDeliverables,
  ] = await Promise.all([
    db.campaign.count({
      where: { creatorId, status: "active" },
    }),
    db.deliverable.count({
      where: {
        creatorId,
        dueDate: { gte: startOfMonth, lte: endOfMonth },
      },
    }),
    db.deliverable.count({
      where: { creatorId },
    }),
    db.deliverable.count({
      where: {
        creatorId,
        status: { in: ["approved", "published"] },
      },
    }),
  ]);

  return {
    activeCampaigns,
    deliverablesDueThisMonth,
    totalDeliverables,
    completedDeliverables,
  };
};
