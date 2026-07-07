"use server";

import { releasePayout } from "@/features/payouts/release-payout";
import { releaseSinglePayoutSchema } from "@/features/payouts/schema";
import { ActionError, adminActionClient } from "@/lib/safe-action";

/**
 * Manual single-payout release. Thin wrapper around `releasePayout`;
 * translates `deferred`/`ineligible`/`issuance_failed` outcomes into ActionErrors.
 */
export const adminReleaseSinglePayoutAction = adminActionClient
  .inputSchema(releaseSinglePayoutSchema)
  .action(async ({ parsedInput }) => {
    const result = await releasePayout({ payoutId: parsedInput.payoutId });

    switch (result.kind) {
      case "released":
        return {
          payoutId: result.payoutId,
          transferId: result.transferId,
          amount: result.amountCents,
        };
      case "already_released":
        return {
          payoutId: result.payoutId,
          transferId: result.transferId,
          amount: 0,
        };
      case "deferred":
      case "ineligible":
      case "issuance_failed":
      case "transfer_failed":
        throw new ActionError(result.reason);
    }
  });
