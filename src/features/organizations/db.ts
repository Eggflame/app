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
  data: Partial<Organization>,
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
