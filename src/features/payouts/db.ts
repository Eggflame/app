import { db } from "@/lib/prisma";
import { getStripeTransfer } from "./stripe";

// ── Types ───────────────────────────────────────────────────

export type EnrichedPayout = {
  id: string;
  stripeTransferId: string | null;
  platformFeeRate: number;
  createdAt: Date;
  campaign: { id: string; name: string };
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string };
  transfer: {
    id: string;
    amount: number;
    currency: string;
    created: Date;
  } | null;
};

export type PayoutSummary = {
  totalEarned: number;
  pendingAmount: number;
  recentPayouts: {
    date: Date;
    amount: number;
    campaignName: string | null;
  }[];
};

// ── Shared includes ─────────────────────────────────────────

const payoutInclude = {
  campaign: {
    select: {
      id: true,
      name: true,
      brand: { select: { id: true, name: true, slug: true } },
      creator: {
        select: {
          id: true,
          name: true,
          slug: true,
          stripeAccountId: true,
        },
      },
    },
  },
} as const;

// ── DB queries ──────────────────────────────────────────────

export async function createPayoutRecord(data: {
  campaignId: string;
  platformFeeRate: number;
}) {
  return await db.payout.create({
    data: {
      campaignId: data.campaignId,
      platformFeeRate: data.platformFeeRate,
    },
  });
}

export async function getPayoutByCampaignId(campaignId: string) {
  return await db.payout.findUnique({
    where: { campaignId },
    include: payoutInclude,
  });
}

export async function getPayoutsByCreatorId(creatorId: string) {
  return await db.payout.findMany({
    where: { campaign: { creatorId } },
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function getAllPayouts() {
  return await db.payout.findMany({
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function updatePayoutTransfer(
  payoutId: string,
  stripeTransferId: string,
) {
  return await db.payout.update({
    where: { id: payoutId },
    data: { stripeTransferId },
  });
}

// ── Stripe enrichment ───────────────────────────────────────

export async function enrichPayout(
  payout: NonNullable<Awaited<ReturnType<typeof getPayoutByCampaignId>>>,
): Promise<EnrichedPayout> {
  let transfer: EnrichedPayout["transfer"] = null;
  if (payout.stripeTransferId) {
    const stripeTransfer = await getStripeTransfer(payout.stripeTransferId);
    transfer = {
      id: stripeTransfer.id,
      amount: stripeTransfer.amount,
      currency: stripeTransfer.currency,
      created: new Date(stripeTransfer.created * 1000),
    };
  }

  const creator = payout.campaign.creator;
  if (!creator) {
    throw new Error(
      `Payout ${payout.id} has a campaign with no creator assigned`,
    );
  }

  return {
    id: payout.id,
    stripeTransferId: payout.stripeTransferId,
    platformFeeRate: payout.platformFeeRate,
    createdAt: payout.createdAt,
    campaign: { id: payout.campaign.id, name: payout.campaign.name },
    brand: payout.campaign.brand,
    creator: { id: creator.id, name: creator.name, slug: creator.slug },
    transfer,
  };
}

export async function enrichPayouts(
  payouts: NonNullable<Awaited<ReturnType<typeof getPayoutByCampaignId>>>[],
): Promise<EnrichedPayout[]> {
  return await Promise.all(payouts.map(enrichPayout));
}

// ── Creator payout summary ──────────────────────────────────

export async function getCreatorPayoutSummary(
  creatorId: string,
): Promise<PayoutSummary> {
  const payouts = await getPayoutsByCreatorId(creatorId);
  const enriched = await enrichPayouts(
    payouts as NonNullable<Awaited<ReturnType<typeof getPayoutByCampaignId>>>[],
  );

  let totalEarned = 0;
  let pendingAmount = 0;
  const releasedPayouts: PayoutSummary["recentPayouts"] = [];

  for (const p of enriched) {
    if (p.transfer) {
      totalEarned += p.transfer.amount;
      releasedPayouts.push({
        date: p.transfer.created,
        amount: p.transfer.amount,
        campaignName: p.campaign.name,
      });
    }
  }

  // Sort by date descending, take last 5
  releasedPayouts.sort((a, b) => b.date.getTime() - a.date.getTime());
  const recentPayouts = releasedPayouts.slice(0, 5);

  return { totalEarned, pendingAmount, recentPayouts };
}
