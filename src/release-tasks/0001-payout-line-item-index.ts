import { findDuplicatePayouts } from "@/scripts/duplicate-payouts";
import { indexTask } from "@/scripts/index-task";

export default indexTask(
  "payout",
  {
    key: { lineItemId: 1 },
    name: "payout_lineItemId_unique",
    unique: true,
    partialFilterExpression: { lineItemId: { $type: "objectId" } },
  },
  async () => {
    const duplicates = await findDuplicatePayouts();
    return {
      blocked: duplicates.length > 0,
      message: `${duplicates.length} line items have more than one payout. pnpm script:find-duplicate-payouts lists them.`,
    };
  },
);
