import { db } from "@/lib/prisma";

export const PAYOUT_TRANSFER_INDEX = {
  key: { stripeTransferId: 1 },
  name: "payout_stripeTransferId_unique",
  unique: true,
  partialFilterExpression: { stripeTransferId: { $type: "string" } },
};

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

export async function createPayoutTransferIndex() {
  await db.$runCommandRaw({
    createIndexes: "payout",
    indexes: [PAYOUT_TRANSFER_INDEX],
  });
}
