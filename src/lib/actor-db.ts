import { db } from "@/lib/prisma";

export const hasPassword = async (userId: string) => {
  const account = await db.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { id: true },
  });
  return !!account;
};

export const getBrandByOrganizationId = async (organizationId: string) => {
  return await db.brand.findUnique({ where: { organizationId } });
};

export const getCreatorByOrganizationId = async (organizationId: string) => {
  return await db.creator.findUnique({ where: { organizationId } });
};

export const getBrandForMember = async (
  userId: string,
  activeOrganizationId: string | null | undefined,
) => {
  return await db.brand.findFirst({
    where: {
      organization: { members: { some: { userId } } },
      ...(activeOrganizationId ? { organizationId: activeOrganizationId } : {}),
    },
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
      organization: { members: { some: { userId } } },
      ...(activeOrganizationId ? { organizationId: activeOrganizationId } : {}),
    },
    include: { organization: true },
  });
};

export const getPlatformByOrganizationId = async (organizationId: string) => {
  return db.platform.findUnique({ where: { organizationId } });
};
