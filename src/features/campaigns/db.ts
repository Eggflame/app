import type {
  CampaignSchemaOptions,
  CreateCampaignInput,
  UpdateCampaignInput,
} from "@/features/campaigns/schema";
import type { CampaignStatus } from "@/features/campaigns/status";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/prisma";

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

export const getRecentCampaigns = async (
  take: number = 5,
  statuses?: CampaignStatus[],
) => {
  return await db.campaign.findMany({
    where: statuses && statuses.length > 0 ? { status: { in: statuses } } : {},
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
              description: item.description ?? "",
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
    include: { lineItems: { select: { id: true } } },
  });
  if (!existing) return null;

  const operations: Prisma.PrismaPromise<unknown>[] = [];

  // Scalar field updates on Campaign.
  const scalarData: Record<string, unknown> = {};
  if (data.name !== undefined) scalarData.name = data.name;
  if (data.brief !== undefined) scalarData.brief = data.brief;
  if (data.referenceId !== undefined) scalarData.referenceId = data.referenceId;
  if (typeof data.platformFeeAmount === "number") {
    scalarData.platformFeeAmount = Math.round(data.platformFeeAmount * 100);
  }
  if (Object.keys(scalarData).length > 0) {
    operations.push(db.campaign.update({ where: { id }, data: scalarData }));
  }

  // Line items reconciliation: snapshot replaces the existing set.
  if (data.lineItems !== undefined) {
    const incoming = data.lineItems;
    const incomingIds = new Set(
      incoming.filter((li) => li.id !== undefined).map((li) => li.id as string),
    );
    const existingIds = existing.lineItems.map((li) => li.id);

    // Delete rows the client no longer references.
    for (const existingId of existingIds) {
      if (!incomingIds.has(existingId)) {
        operations.push(
          db.campaignLineItem.delete({ where: { id: existingId } }),
        );
      }
    }

    // Upsert remaining rows.
    for (const li of incoming) {
      if (li.id) {
        operations.push(
          db.campaignLineItem.update({
            where: { id: li.id },
            data: {
              description: li.description ?? "",
              amount: Math.round(li.amount * 100),
              creatorId: li.creatorId,
            },
          }),
        );
      } else {
        operations.push(
          db.campaignLineItem.create({
            data: {
              campaignId: id,
              description: li.description ?? "",
              amount: Math.round(li.amount * 100),
              creatorId: li.creatorId,
            },
          }),
        );
      }
    }
  }

  if (operations.length > 0) {
    await db.$transaction(operations);
  }

  return await db.campaign.findUnique({
    where: { id },
    include: { brand: { include: { organization: true } } },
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

export const getCreatorDashboardStats = async (creatorId: string) => {
  const activeCampaigns = await db.campaign.count({
    where: {
      status: "active",
      lineItems: { some: { creatorId } },
    },
  });

  return { activeCampaigns };
};
