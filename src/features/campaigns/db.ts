import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  CreateLineItemInput,
  UpdateCampaignInput,
  UpdateLineItemInput,
} from "@/features/campaigns/schema";
import { db } from "@/lib/prisma";

// ── Campaign queries ────────────────────────────────────────

export const getCampaigns = async () => {
  return await db.campaign.findMany({
    select: { id: true, name: true, status: true, currency: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
};

export const getCampaignsByOrganization = async (
  organizationId: string,
  options: CampaignSchemaOptions & { organizationType?: "brand" | "creator" },
) => {
  const orgType = options.organizationType ?? "brand";

  const where =
    orgType === "brand"
      ? { brand: { organizationId } }
      : {
          lineItems: { some: { creator: { organizationId } } },
        };

  return await db.campaign.findMany({
    where,
    include: {
      brand: options.expand?.includes("brand")
        ? { include: { organization: { select: { name: true } } } }
        : false,
    },
    take: options.pageSize,
    ...(options.cursor && { skip: 1, cursor: { id: options.cursor } }),
    orderBy:
      options.sort && options.order
        ? { [options.sort]: options.order }
        : { createdAt: "desc" },
  });
};

export const getCampaignById = async (
  id: string,
  organizationId: string,
  options?: Pick<CampaignSchemaOptions, "expand"> & {
    organizationType?: "brand" | "creator";
  },
) => {
  const orgType = options?.organizationType ?? "brand";

  const where =
    orgType === "brand"
      ? { id, brand: { organizationId } }
      : { id, lineItems: { some: { creator: { organizationId } } } };

  return await db.campaign.findFirst({
    where,
    include: {
      brand: options?.expand?.includes("brand")
        ? { include: { organization: { select: { name: true } } } }
        : false,
    },
  });
};

export const countCampaigns = async () => {
  return await db.campaign.count();
};

export const countActiveCampaigns = async () => {
  return await db.campaign.count({
    where: { status: "active" },
  });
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
      brand: { select: { organization: { select: { name: true } } } },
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
    include: { brand: { include: { organization: true } } },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
};

export const getAdminCampaignById = async (id: string) => {
  return await db.campaign.findUnique({ where: { id } });
};

export const getAdminCampaignWithRelations = async (id: string) => {
  return await db.campaign.findUnique({
    where: { id },
    include: {
      brand: { include: { organization: true } },
      lineItems: {
        include: { creator: { include: { organization: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
};

export const createCampaign = async (
  brandId: string,
  data: CreateCampaignInput,
) => {
  const { lineItems, ...campaignData } = data;

  // Snapshot the brand's current currency onto the campaign at creation
  // time so historical campaigns remain readable if the brand's currency
  // preference later changes.
  const brand = await db.brand.findUniqueOrThrow({
    where: { id: brandId },
    select: { currency: true },
  });

  return await db.campaign.create({
    data: {
      name: campaignData.name,
      brief: campaignData.brief,
      referenceId: campaignData.referenceId,
      status: campaignData.status ?? "draft",
      currency: brand.currency,
      brandId,
      ...(typeof campaignData.platformFeeAmount === "number" && {
        platformFeeAmount: Math.round(campaignData.platformFeeAmount * 100),
      }),
      ...(lineItems &&
        lineItems.length > 0 && {
          lineItems: {
            create: lineItems.map((item) => ({
              description: item.description,
              amount: Math.round(item.amount * 100),
              creatorId: item.creatorId,
            })),
          },
        }),
    },
    include: {
      brand: { include: { organization: true } },
      lineItems: true,
    },
  });
};

export const updateCampaign = async (
  id: string,
  organizationId: string,
  data: UpdateCampaignInput,
) => {
  const existing = await db.campaign.findFirst({
    where: { id, brand: { organizationId } },
  });
  if (!existing) return null;

  return await db.campaign.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.brief !== undefined && { brief: data.brief }),
      ...(data.referenceId !== undefined && { referenceId: data.referenceId }),
    },
    include: { brand: { include: { organization: true } } },
  });
};

export const updateCampaignFee = async (
  id: string,
  platformFeeAmountCents: number,
) => {
  return await db.campaign.update({
    where: { id },
    data: { platformFeeAmount: platformFeeAmountCents },
  });
};

export const deleteCampaign = async (id: string, organizationId: string) => {
  const existing = await db.campaign.findFirst({
    where: { id, brand: { organizationId } },
  });
  if (!existing) return null;

  await db.campaign.delete({ where: { id } });
  return existing;
};

export const deleteCampaignsByOrganizationId = async (
  organizationId: string,
) => {
  return await db.campaign.deleteMany({
    where: { brand: { organizationId } },
  });
};

// ── Line item queries ──────────────────────────────────────

export const getLineItemsByCampaignId = async (campaignId: string) => {
  return await db.campaignLineItem.findMany({
    where: { campaignId },
    include: {
      creator: {
        select: {
          id: true,
          organization: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
};

export const getLineItemById = async (id: string) => {
  return await db.campaignLineItem.findUnique({ where: { id } });
};

export const createLineItem = async (
  campaignId: string,
  data: CreateLineItemInput,
) => {
  return await db.campaignLineItem.create({
    data: {
      campaignId,
      description: data.description,
      amount: Math.round(data.amount * 100),
      creatorId: data.creatorId,
    },
    include: {
      creator: {
        select: {
          id: true,
          organization: { select: { name: true } },
        },
      },
    },
  });
};

export const updateLineItem = async (id: string, data: UpdateLineItemInput) => {
  return await db.campaignLineItem.update({
    where: { id },
    data: {
      ...(data.description !== undefined && { description: data.description }),
      ...(data.amount !== undefined && {
        amount: Math.round(data.amount * 100),
      }),
      ...(data.creatorId !== undefined && {
        creatorId: data.creatorId,
      }),
    },
    include: {
      creator: {
        select: {
          id: true,
          organization: { select: { name: true } },
        },
      },
    },
  });
};

export const deleteLineItem = async (id: string) => {
  return await db.campaignLineItem.delete({ where: { id } });
};

// ── Creator campaign list with payouts ─────────────────────

export const getCreatorCampaignsWithPayouts = async (creatorId: string) => {
  return await db.campaign.findMany({
    where: {
      lineItems: { some: { creatorId } },
    },
    include: {
      brand: { select: { organization: { select: { name: true } } } },
      lineItems: {
        where: { creatorId },
        select: { id: true, amount: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
};

// ── Creator dashboard queries ───────────────────────────────

export const getCreatorDashboardStats = async (creatorId: string) => {
  const activeCampaigns = await db.campaign.count({
    where: {
      status: "active",
      lineItems: { some: { creatorId } },
    },
  });

  return { activeCampaigns };
};
