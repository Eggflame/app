import {
  creatorVatSelect,
  deriveVatTreatment,
} from "@/features/self-billed-invoices/vat-treatment";
import type { Prisma } from "@/generated/prisma/client";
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

type OwedPayoutInput = {
  currency: string;
  lineItem: { amount: number; creatorId: string } | null;
};

/**
 * Sums approved-but-unreleased payouts per creator (the "Owed" column),
 * bucketed by currency since a creator can be paid across brands in
 * different currencies. Keeps only each creator's largest currency bucket,
 * the same primary-currency simplification `getPendingPayoutsSummary` uses
 * for the payouts dashboard.
 */
export function deriveOwedByCreator(
  payouts: OwedPayoutInput[],
): Map<string, { totalCents: number; currency: string }> {
  const byCreator = new Map<string, Map<string, number>>();
  for (const payout of payouts) {
    if (!payout.lineItem) continue;
    const { creatorId, amount } = payout.lineItem;
    const currency = (payout.currency || "EUR").toUpperCase();
    const byCurrency = byCreator.get(creatorId) ?? new Map<string, number>();
    byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + amount);
    byCreator.set(creatorId, byCurrency);
  }

  const result = new Map<string, { totalCents: number; currency: string }>();
  for (const [creatorId, byCurrency] of byCreator) {
    let currency = "EUR";
    let totalCents = 0;
    for (const [c, t] of byCurrency) {
      if (t > totalCents) {
        totalCents = t;
        currency = c;
      }
    }
    result.set(creatorId, { totalCents, currency });
  }
  return result;
}

/** Creators list page: stage facts, region, channels, payout mode, active campaigns, and delete blocker. */
export const getCreatorsForAdminTable = async () => {
  return await db.creator.findMany({
    select: {
      id: true,
      stripeAccountId: true,
      stripeVerified: true,
      currency: true,
      taxCountry: true,
      payoutMode: true,
      organization: {
        select: {
          id: true,
          name: true,
          createdAt: true,
          members: {
            where: { role: "owner" },
            select: {
              user: {
                select: {
                  accounts: {
                    where: { providerId: "credential" },
                    select: { id: true },
                  },
                },
              },
            },
          },
        },
      },
      channels: { select: { platform: true } },
      campaignLineItems: {
        select: {
          campaignId: true,
          campaign: { select: { status: true } },
          _count: { select: { payouts: true } },
        },
      },
    },
  });
};

export const getCreatorById = async (id: string) => {
  return await db.creator.findUnique({ where: { id } });
};

export const getCreatorsVatByIds = async (ids: string[]) => {
  return await db.creator.findMany({
    where: { id: { in: ids } },
    select: { id: true, ...creatorVatSelect },
  });
};

/**
 * Minimal projection for the public onboarding page (`/stripe/onboarding`).
 * Deliberately narrow — anyone holding the token can view it — so it exposes
 * only the denormalized Stripe status and the organisation name.
 */
export const getCreatorForOnboarding = async (id: string) => {
  return await db.creator.findUnique({
    where: { id },
    select: {
      stripeAccountId: true,
      stripeVerified: true,
      organization: { select: { name: true } },
    },
  });
};

export const getCreatorByOrganizationId = async (organizationId: string) => {
  return await db.creator.findUnique({ where: { organizationId } });
};

export const getCreatorWithChannelIds = async (organizationId: string) => {
  return await db.creator.findUnique({
    where: { organizationId },
    include: { channels: { select: { id: true } } },
  });
};

export const createCreator = async (
  data: Prisma.CreatorUncheckedCreateInput,
) => {
  return await db.creator.create({ data });
};

export const updateCreatorSettings = async (
  id: string,
  data: Pick<Prisma.CreatorUncheckedUpdateInput, "payoutMode" | "taxCountry">,
) => {
  return await db.creator.update({ where: { id }, data });
};

export const getCreatorOwner = async (organizationId: string) => {
  const member = await db.member.findFirst({
    where: { organizationId, role: "owner" },
    select: { user: { select: { id: true, name: true, email: true } } },
  });
  return member?.user ?? null;
};

export const updateCreatorStripeAccountFields = async (
  id: string,
  data: Prisma.CreatorUpdateInput,
) => {
  return await db.creator.update({ where: { id }, data });
};

export const deleteChannelsByIds = async (ids: string[]) => {
  await db.channel.deleteMany({ where: { id: { in: ids } } });
};

export const updateChannel = async (
  id: string,
  data: Prisma.ChannelUpdateInput,
) => {
  return await db.channel.update({ where: { id }, data });
};

export const createChannels = async (data: Prisma.ChannelCreateManyInput[]) => {
  await db.channel.createMany({ data });
};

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
          url: true,
          followerCount: true,
        },
        orderBy: [{ followerCount: "desc" }, { createdAt: "asc" }],
      },
      ...creatorVatSelect,
    },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.organization.name,
    stripeVerified: c.stripeVerified,
    currency: c.currency,
    channels: c.channels,
    taxCountry: c.taxCountry,
    vatTreatment: deriveVatTreatment(c),
  }));
};

export const getOwedPayoutsForCreator = async (creatorId: string) => {
  return await db.payout.findMany({
    where: {
      stripeTransferId: null,
      lineItem: { creatorId },
      campaign: { invoices: { some: { stripeInvoiceStatus: "paid" } } },
    },
    select: {
      currency: true,
      lineItem: { select: { amount: true, creatorId: true } },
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
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              accounts: {
                where: { providerId: "credential" },
                select: { id: true },
              },
            },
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
    select: {
      id: true,
      name: true,
      status: true,
      createdAt: true,
      brand: { select: { organization: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    ...org,
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      createdAt: c.createdAt,
      brand: { name: c.brand.organization.name },
    })),
  };
};
