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

/**
 * Verified creators shaped for the campaign-create page's line items
 * picker. Includes the first channel so we can show platform + handle +
 * follower count alongside the creator name without an extra round trip
 * once the admin picks them.
 *
 * "Verified" matches the rest of the admin app: the creator has a Stripe
 * Connect account that has been onboarded (stripeAccountId set). The
 * stricter live `canReceivePayouts` check is done in the admin layout —
 * mirroring it here would require a Stripe API call per creator on every
 * page load. The action layer revalidates payout-readiness when a payout
 * actually fires.
 */
export const getVerifiedCreatorsForCampaignCreate = async () => {
  const rows = await db.creator.findMany({
    where: { stripeAccountId: { not: null } },
    select: {
      id: true,
      organization: { select: { name: true } },
      channels: {
        select: {
          platform: true,
          handle: true,
          followerCount: true,
        },
        take: 1,
      },
    },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.organization.name,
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
