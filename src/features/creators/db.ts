import { db } from "@/lib/prisma";

export async function getCreatorByStripeAccountId(stripeAccountId: string) {
  return await db.creator.findFirst({
    where: { stripeAccountId },
    include: { organization: true },
  });
}

export async function updateCreatorStripeVerified(
  id: string,
  stripeVerified: boolean,
) {
  return await db.creator.update({
    where: { id },
    data: { stripeVerified },
  });
}

export const getAllCreators = async () => {
  const rows = await db.creator.findMany({
    select: { id: true, organization: { select: { name: true } } },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((r) => ({ id: r.id, name: r.organization.name }));
};

export const getCreatorsWithStripeAccounts = async () => {
  const creators = await db.creator.findMany({
    where: { stripeAccountId: { not: null } },
    select: {
      id: true,
      stripeAccountId: true,
      organization: { select: { name: true } },
    },
    orderBy: { organization: { name: "asc" } },
  });

  return creators.map((c) => ({
    id: c.id,
    name: c.organization.name,
    stripeAccountId: c.stripeAccountId,
  }));
};

export const getCreatorsWithMembers = async () => {
  return await db.organization.findMany({
    where: { creator: { isNot: null } },
    include: {
      members: { where: { role: "owner" }, include: { user: true } },
    },
  });
};

export const getCreatorDetail = async (organizationId: string) => {
  const org = await db.organization.findFirst({
    where: { id: organizationId, creator: { isNot: null } },
    include: {
      creator: true,
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      invitations: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!org || !org.creator) return null;

  const campaigns = await db.campaign.findMany({
    where: {
      lineItems: { some: { creatorId: org.creator.id } },
    },
    include: {
      brand: { select: { organization: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  return { ...org, campaigns };
};
