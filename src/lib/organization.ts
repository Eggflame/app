import { db } from "@/lib/prisma";

export const getBrandByOrganizationId = async (organizationId: string) => {
  return await db.brand.findUnique({ where: { organizationId } });
};

export const getCreatorByOrganizationId = async (organizationId: string) => {
  return await db.creator.findUnique({ where: { organizationId } });
};

const memberOrganizationIds = async (
  userId: string,
  activeOrganizationId: string | null | undefined,
) => {
  if (activeOrganizationId) return activeOrganizationId;
  // biome-ignore lint/plugin/no-unbounded-find-many: memberships of one user
  const memberships = await db.member.findMany({
    where: { userId },
    select: { organizationId: true },
  });
  return { in: memberships.map((m) => m.organizationId) };
};

export const getBrandForMember = async (
  userId: string,
  activeOrganizationId: string | null | undefined,
) => {
  return await db.brand.findFirst({
    where: {
      organizationId: await memberOrganizationIds(userId, activeOrganizationId),
      organization: { members: { some: { userId } } },
    },
    orderBy: { id: "asc" },
    select: {
      id: true,
      organizationId: true,
      stripeCustomerId: true,
      billingEmail: true,
      billingAddress: true,
      taxId: true,
      taxIdType: true,
      currency: true,
      paymentTerms: true,
      organization: { select: { id: true, name: true } },
    },
  });
};

export const getCreatorForMember = async (
  userId: string,
  activeOrganizationId: string | null | undefined,
) => {
  return await db.creator.findFirst({
    where: {
      organizationId: await memberOrganizationIds(userId, activeOrganizationId),
      organization: { members: { some: { userId } } },
    },
    orderBy: { id: "asc" },
    include: { organization: true },
  });
};

export const getPlatformByOrganizationId = async (organizationId: string) => {
  return db.platform.findUnique({ where: { organizationId } });
};
