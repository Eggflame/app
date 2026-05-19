import { db } from "@/lib/prisma";

export async function getCreatorByStripeAccountId(stripeAccountId: string) {
  return await db.creator.findFirst({
    where: { stripeAccountId },
    include: { organization: true },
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
      stripeVerified: true,
      organization: { select: { name: true } },
    },
    orderBy: { organization: { name: "asc" } },
  });

  return creators.map((c) => ({
    id: c.id,
    name: c.organization.name,
    stripeAccountId: c.stripeAccountId,
    stripeVerified: c.stripeVerified,
  }));
};

/**
 * Creators shaped for the campaign-create page's line items picker.
 * Includes the first channel so we can show platform + handle +
 * follower count alongside the creator name without an extra round trip
 * once the admin picks them.
 *
 * The caller is expected to apply `verifiedCreatorsOnly` from
 * `@/features/eligibility/eligibility` — filtering lives in that pure
 * module so every picker shares one rule.
 */
export const getCreatorsForCampaignCreate = async () => {
  const rows = await db.creator.findMany({
    select: {
      id: true,
      stripeVerified: true,
      organization: { select: { name: true } },
      channels: {
        select: {
          platform: true,
          handle: true,
          followerCount: true,
        },
        orderBy: [{ followerCount: "desc" }, { createdAt: "asc" }],
        take: 1,
      },
    },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.organization.name,
    stripeVerified: c.stripeVerified,
    primaryChannel: c.channels[0] ?? null,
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
      creator: {
        include: {
          channels: {
            orderBy: [{ followerCount: "desc" }, { createdAt: "asc" }],
          },
        },
      },
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      invitations: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!org?.creator) return null;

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
