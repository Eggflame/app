import { findDuplicatePayoutTransfers } from "@/scripts/duplicate-payout-transfers";
import { indexTask } from "@/scripts/index-task";

export default indexTask(
  "payout",
  {
    key: { stripeTransferId: 1 },
    name: "payout_stripeTransferId_unique",
    unique: true,
    partialFilterExpression: { stripeTransferId: { $type: "string" } },
  },
  async () => {
    const duplicates = await findDuplicatePayoutTransfers();
    return {
      blocked: duplicates.length > 0,
      message: `${duplicates.length} transfers are held by more than one payout. pnpm script:find-duplicate-payout-transfers lists them.`,
    };
  },
);
