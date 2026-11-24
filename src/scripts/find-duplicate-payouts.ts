import "dotenv/config";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

/**
 * Lists every line item with more than one payout, with its campaign, payout
 * ids and whether each payout already has a Stripe transfer. Read only. Exits
 * with code 1 when any line item has duplicates, because the unique index from
 * `pnpm script:create-payout-line-item-index` cannot be built until an admin
 * resolves them by hand.
 *
 * Run with:
 *   pnpm script:find-duplicate-payouts
 */

type DuplicateGroup = {
  _id: { $oid: string };
  campaignId: { $oid: string };
  payouts: {
    id: { $oid: string };
    stripeTransferId?: string | null;
    createdAt?: { $date: string };
  }[];
};

async function main() {
  const result = (await db.$runCommandRaw({
    aggregate: "payout",
    pipeline: [
      { $match: { lineItemId: { $type: "objectId" } } },
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: "$lineItemId",
          campaignId: { $first: "$campaignId" },
          payouts: {
            $push: {
              id: "$_id",
              stripeTransferId: "$stripeTransferId",
              createdAt: "$createdAt",
            },
          },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
      { $project: { campaignId: 1, payouts: 1 } },
    ],
    cursor: {},
  })) as { cursor: { firstBatch: DuplicateGroup[] } };

  const groups = result.cursor.firstBatch;
  for (const group of groups) {
    logger.warn(
      {
        lineItemId: group._id.$oid,
        campaignId: group.campaignId.$oid,
        payouts: group.payouts.map((payout) => ({
          id: payout.id.$oid,
          createdAt: payout.createdAt?.$date ?? null,
          hasTransfer: Boolean(payout.stripeTransferId),
          stripeTransferId: payout.stripeTransferId ?? null,
        })),
      },
      "Line item has more than one payout",
    );
  }
  logger.info(
    { lineItemsWithDuplicates: groups.length },
    "Duplicate payout check finished",
  );
  if (groups.length > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    logger.error({ error }, "Duplicate payout check failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
