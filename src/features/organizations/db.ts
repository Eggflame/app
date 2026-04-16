import type { Organization } from "@/generated/prisma/client";
import type { OrganizationType } from "@/generated/prisma/enums";
import { db } from "@/lib/prisma";

export const getOrganizationsPaginated = async (options: {
  cursor?: string | null;
  pageSize?: number;
  order?: "asc" | "desc" | null;
  type?: "brand" | "creator";
}) => {
  const take = options.pageSize ?? 20;
  return await db.organization.findMany({
    where: options.type ? { type: options.type } : undefined,
    take: take + 1,
    ...(options.cursor ? { skip: 1, cursor: { id: options.cursor } } : {}),
    orderBy: { createdAt: options.order ?? "desc" },
  });
};

export const getOrganizationBySlug = async (slug: string) => {
  return await db.organization.findUnique({
    where: { slug },
  });
};

export const getOrganizationById = async (id: string) => {
  return await db.organization.findUnique({
    where: { id },
  });
};

export const countOrganizationsByType = async (type?: OrganizationType) => {
  return await db.organization.count({
    where: type ? { type } : undefined,
  });
};

export const getAllOrganizationsByType = async (type: OrganizationType) => {
  return await db.organization.findMany({
    where: { type },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
};

export const getCreatorsWithStripeAccounts = async () => {
  return await db.organization.findMany({
    where: {
      type: "creator",
      stripeAccountId: { not: null },
    },
    select: { id: true, name: true, stripeAccountId: true },
    orderBy: { name: "asc" },
  });
};

export const getOrganizationsWithMembers = async (type: OrganizationType) => {
  return await db.organization.findMany({
    where: {
      type: { equals: type },
    },
    include: {
      members: {
        where: { role: "owner" },
        include: { user: true },
      },
    },
  });
};

export const getOrganizationWithRelationsForBrand = async (id: string) => {
  return await db.organization.findFirst({
    where: { id, type: "brand" },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      invitations: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
      campaigns: {
        include: {
          lineItems: {
            where: { creatorId: { not: null } },
            select: { creator: { select: { name: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
};

export const getOrganizationWithRelationsForCreator = async (id: string) => {
  const org = await db.organization.findFirst({
    where: { id, type: "creator" },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      invitations: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!org) return null;

  // Fetch campaigns linked through line items
  const campaigns = await db.campaign.findMany({
    where: {
      lineItems: { some: { creatorId: id } },
    },
    include: { brand: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return { ...org, campaigns };
};

export const createOrganization = async ({
  name,
  slug,
  type,
}: {
  name: string;
  slug: string;
  type: OrganizationType;
}) => {
  return await db.organization.create({
    data: { name, slug, type, createdAt: new Date() },
  });
};

export const updateOrganization = async (
  id: string,
  data: Partial<Omit<Organization, "id" | "createdAt">>,
) => {
  return await db.organization.update({
    where: { id },
    data,
  });
};

export const deleteOrganizationById = async (id: string) => {
  return await db.organization.delete({
    where: { id },
  });
};

export const canDeleteOrganization = async (
  id: string,
): Promise<{ success: boolean; message: string }> => {
  const activeCampaigns = await db.campaign.count({
    where: {
      brandId: id,
      status: { in: ["active", "completed"] },
    },
  });
  if (activeCampaigns > 0) {
    return {
      success: false,
      message: `Has ${activeCampaigns} active/completed campaign${activeCampaigns !== 1 ? "s" : ""}`,
    };
  }

  const creatorActiveCampaigns = await db.campaign.count({
    where: {
      lineItems: { some: { creatorId: id } },
      status: { in: ["active", "completed"] },
    },
  });
  if (creatorActiveCampaigns > 0) {
    return {
      success: false,
      message: `Has ${creatorActiveCampaigns} active/completed campaign${creatorActiveCampaigns !== 1 ? "s" : ""} as creator`,
    };
  }

  const invoiceCount = await db.invoice.count({
    where: { brandId: id },
  });
  if (invoiceCount > 0) {
    return {
      success: false,
      message: `Has ${invoiceCount} invoice${invoiceCount !== 1 ? "s" : ""}`,
    };
  }

  const payoutCount = await db.payout.count({
    where: { lineItem: { creatorId: id } },
  });
  if (payoutCount > 0) {
    return {
      success: false,
      message: `Has ${payoutCount} payout${payoutCount !== 1 ? "s" : ""}`,
    };
  }

  return { success: true, message: "Safe to delete" };
};
