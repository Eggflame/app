import { db } from "@/lib/prisma";

export const DUPLICATE_PAYOUTS_PIPELINE = [
  { $match: { lineItemId: { $type: "objectId" } } },
  {
    $group: {
      _id: "$lineItemId",
      campaignId: { $first: "$campaignId" },
      payouts: {
        $push: {
          id: "$_id",
          createdAt: "$createdAt",
          stripeTransferId: "$stripeTransferId",
          selfBillingStatus: "$selfBillingStatus",
        },
      },
      count: { $sum: 1 },
    },
  },
  { $match: { count: { $gt: 1 } } },
  { $project: { campaignId: 1, payouts: 1 } },
];

export type DuplicatePayoutGroup = {
  _id: { $oid: string };
  campaignId: { $oid: string };
  payouts: {
    id: { $oid: string };
    createdAt?: { $date: string };
    stripeTransferId?: string | null;
    selfBillingStatus?: string;
  }[];
};

export type DuplicatePayoutReport = {
  lineItemId: string;
  campaignId: string;
  payouts: {
    id: string;
    createdAt: string | null;
    hasTransfer: boolean;
    stripeTransferId: string | null;
    selfBillingStatus: string | null;
  }[];
};

export function toDuplicatePayoutReports(
  groups: DuplicatePayoutGroup[],
): DuplicatePayoutReport[] {
  return groups.map((group) => ({
    lineItemId: group._id.$oid,
    campaignId: group.campaignId.$oid,
    payouts: group.payouts
      .map((payout) => ({
        id: payout.id.$oid,
        createdAt: payout.createdAt?.$date ?? null,
        hasTransfer: Boolean(payout.stripeTransferId),
        stripeTransferId: payout.stripeTransferId ?? null,
        selfBillingStatus: payout.selfBillingStatus ?? null,
      }))
      .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "")),
  }));
}

export async function findDuplicatePayouts() {
  const groups = (await db.payout.aggregateRaw({
    pipeline: DUPLICATE_PAYOUTS_PIPELINE,
  })) as unknown as DuplicatePayoutGroup[];
  return toDuplicatePayoutReports(groups);
}
