import { db } from "@/lib/prisma";

/**
 * Filter for line-item pickers and campaign-create flows: only creators whose
 * cached `stripeVerified` projection is true. The projection is kept current
 * by the Connect account webhook so this avoids a live Stripe round-trip.
 */
export function verifiedCreatorsOnly<T extends { stripeVerified: boolean }>(
  creators: T[],
): T[] {
  return creators.filter((c) => c.stripeVerified);
}

export async function getCreatorByStripeAccountId(stripeAccountId: string) {
  return await db.creator.findFirst({
    where: { stripeAccountId },
    include: { organization: true },
  });
}

export async function setCreatorStripeBuyerCustomerId(
  creatorId: string,
  stripeBuyerCustomerId: string,
): Promise<void> {
  await db.creator.update({
    where: { id: creatorId },
    data: { stripeBuyerCustomerId },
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
 * Creators shaped for the campaign-create line items picker. Includes the
 * first channel so the picker can show platform + handle + follower count
 * without an extra round trip. Caller must apply `verifiedCreatorsOnly`
 * (this file) so every picker shares one rule.
 */
export const getCreatorsForCampaignCreate = async () => {
  const rows = await db.creator.findMany({
    select: {
      id: true,
      stripeVerified: true,
      currency: true,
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
    currency: c.currency,
    primaryChannel: c.channels[0] ?? null,
  }));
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
        include: {
          user: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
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
