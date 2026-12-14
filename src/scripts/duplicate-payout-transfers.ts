import { db } from "@/lib/prisma";

export const DUPLICATE_PAYOUT_TRANSFERS_PIPELINE = [
  { $match: { stripeTransferId: { $type: "string" } } },
  {
    $group: {
      _id: "$stripeTransferId",
      payoutIds: { $push: "$_id" },
      count: { $sum: 1 },
    },
  },
  { $match: { count: { $gt: 1 } } },
];

export type DuplicatePayoutTransferGroup = {
  _id: string;
  payoutIds: { $oid: string }[];
};

export function toDuplicatePayoutTransferReports(
  groups: DuplicatePayoutTransferGroup[],
) {
  return groups.map((group) => ({
    stripeTransferId: group._id,
    payoutIds: group.payoutIds.map((id) => id.$oid),
  }));
}

export async function findDuplicatePayoutTransfers() {
  const groups = (await db.payout.aggregateRaw({
    pipeline: DUPLICATE_PAYOUT_TRANSFERS_PIPELINE,
  })) as unknown as DuplicatePayoutTransferGroup[];
  return toDuplicatePayoutTransferReports(groups);
}
