import { db } from "@/lib/prisma";

// ── Types ───────────────────────────────────────────────────

export type EnrichedPayout = {
  id: string;
  stripeTransferId: string | null;
  selfBillingStatus: "pending" | "issued" | "failed";
  createdAt: Date;
  campaign: { id: string; name: string };
  brand: { id: string; name: string; slug: string };
  creator: { id: string; name: string; slug: string };
  lineItem: { id: string; description: string; amount: number } | null;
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
      brand: {
        select: {
          id: true,
          organization: { select: { name: true, slug: true } },
        },
      },
    },
  },
  lineItem: {
    select: {
      id: true,
      description: true,
      amount: true,
      creator: {
        select: {
          id: true,
          stripeAccountId: true,
          organization: { select: { name: true, slug: true } },
        },
      },
    },
  },
} as const;

// ── DB queries ──────────────────────────────────────────────

export async function createPayoutRecord(data: {
  campaignId: string;
  lineItemId: string;
  /** ISO 4217, snapshotted from `Campaign.currency`. Defaults to "EUR". */
  currency?: string;
}) {
  return await db.payout.create({
    data: {
      campaignId: data.campaignId,
      lineItemId: data.lineItemId,
      ...(data.currency && { currency: data.currency }),
    },
  });
}

export async function getPayoutsByCampaignId(campaignId: string) {
  return await db.payout.findMany({
    where: { campaignId },
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function getPayoutsByCreatorId(creatorId: string) {
  return await db.payout.findMany({
    where: { lineItem: { creatorId } },
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function getAllPayouts() {
  return await db.payout.findMany({
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
}

/**
 * Shape for the per-payout admin list. Includes everything needed to
 * compute the row's platform-fee share, render invoice/payout status,
 * and gate the inline Release button — without N+1 follow-up queries.
 */
export async function getAllPayoutsForAdminList() {
  return await db.payout.findMany({
    include: {
      campaign: {
        select: {
          id: true,
          name: true,
          status: true,
          currency: true,
          platformFeeAmount: true,
          brand: {
            select: {
              id: true,
              organization: { select: { name: true, slug: true } },
            },
          },
          lineItems: { select: { id: true, amount: true } },
          invoices: {
            select: {
              id: true,
              stripeInvoiceStatus: true,
              stripeInvoicePaidAt: true,
              stripeInvoiceAmountDue: true,
              stripeInvoiceAmountPaid: true,
              currency: true,
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
      lineItem: {
        select: {
          id: true,
          description: true,
          amount: true,
          creator: {
            select: {
              id: true,
              organization: { select: { name: true, slug: true } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
}

export async function countPendingPayouts() {
  return await db.payout.count({
    where: { stripeTransferId: null },
  });
}

export async function getPendingPayoutsByCampaignId(campaignId: string) {
  return await db.payout.findMany({
    where: {
      campaignId,
      stripeTransferId: null,
    },
    include: {
      lineItem: {
        include: {
          creator: true,
        },
      },
    },
  });
}

export async function getPayoutByTransferId(stripeTransferId: string) {
  return await db.payout.findFirst({
    where: { stripeTransferId },
  });
}

export async function getUnlinkedPayoutByDestination(
  campaignId: string,
  stripeAccountId: string,
  amount?: number,
) {
  return await db.payout.findFirst({
    where: {
      campaignId,
      stripeTransferId: null,
      lineItem: {
        ...(amount !== undefined && { amount }),
        creator: { stripeAccountId },
      },
    },
  });
}

export async function updatePayoutTransfer(
  payoutId: string,
  stripeTransferId: string,
  transferFields?: {
    stripeTransferAmount: number;
    stripeTransferCurrency: string;
    stripeTransferCreatedAt: Date;
  },
  fxFields?: {
    brandToEurFxQuoteId?: string | null;
    brandToEurFxRate?: number | null;
    eurToCreatorFxQuoteId?: string | null;
    eurToCreatorFxRate?: number | null;
    creatorCurrency?: string | null;
    creatorCurrencyAmount?: number | null;
  },
) {
  return await db.payout.update({
    where: { id: payoutId },
    data: {
      stripeTransferId,
      ...(transferFields && {
        stripeTransferAmount: transferFields.stripeTransferAmount,
        stripeTransferCurrency: transferFields.stripeTransferCurrency,
        stripeTransferCreatedAt: transferFields.stripeTransferCreatedAt,
      }),
      ...(fxFields && fxFields),
    },
  });
}

export async function setPayoutSelfBillingStatus(
  payoutId: string,
  status: "pending" | "issued" | "failed",
) {
  return await db.payout.update({
    where: { id: payoutId },
    data: { selfBillingStatus: status },
  });
}

export async function updatePayoutStripeFields(
  id: string,
  data: {
    stripeTransferAmount?: number | null;
    stripeTransferCurrency?: string | null;
    stripeTransferCreatedAt?: Date | null;
  },
) {
  return await db.payout.update({
    where: { id },
    data,
  });
}

// ── Local enrichment (reads from denormalized fields) ──────

export function toEnrichedPayout(
  payout: NonNullable<
    Awaited<ReturnType<typeof getPayoutsByCampaignId>>
  >[number],
): EnrichedPayout {
  const creator = payout.lineItem?.creator;
  if (!creator) {
    throw new Error(`Payout ${payout.id} has no creator linked via line item`);
  }

  return {
    id: payout.id,
    stripeTransferId: payout.stripeTransferId,
    selfBillingStatus: payout.selfBillingStatus,
    createdAt: payout.createdAt,
    campaign: { id: payout.campaign.id, name: payout.campaign.name },
    brand: payout.campaign.brand
      ? {
          id: payout.campaign.brand.id,
          name: payout.campaign.brand.organization.name,
          slug: payout.campaign.brand.organization.slug,
        }
      : { id: "", name: "", slug: "" },
    creator: {
      id: creator.id,
      name: creator.organization.name,
      slug: creator.organization.slug,
    },
    lineItem: payout.lineItem
      ? {
          id: payout.lineItem.id,
          description: payout.lineItem.description,
          amount: payout.lineItem.amount,
        }
      : null,
    transfer:
      payout.stripeTransferId && payout.stripeTransferAmount != null
        ? {
            id: payout.stripeTransferId,
            amount: payout.stripeTransferAmount,
            currency: payout.stripeTransferCurrency ?? "eur",
            created: payout.stripeTransferCreatedAt ?? payout.createdAt,
          }
        : null,
  };
}

export function toEnrichedPayouts(
  payouts: NonNullable<Awaited<ReturnType<typeof getPayoutsByCampaignId>>>,
): EnrichedPayout[] {
  return payouts.map(toEnrichedPayout);
}

// ── Creator payout summary ──────────────────────────────────

export async function getCreatorPayoutSummary(
  creatorId: string,
): Promise<PayoutSummary> {
  const payouts = await getPayoutsByCreatorId(creatorId);
  const enriched = toEnrichedPayouts(payouts);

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
    } else if (p.lineItem) {
      pendingAmount += p.lineItem.amount;
    }
  }

  // Sort by date descending, take last 5
  releasedPayouts.sort((a, b) => b.date.getTime() - a.date.getTime());
  const recentPayouts = releasedPayouts.slice(0, 5);

  return { totalEarned, pendingAmount, recentPayouts };
}
