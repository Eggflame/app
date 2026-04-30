"use server";

import { releasePayoutCore } from "@/features/payouts/release-payout";
import { releaseSinglePayoutSchema } from "@/features/payouts/schema";
import { ActionError, adminActionClient } from "@/lib/safe-action";

/**
 * Release a single payout to the creator (manual mode).
 *
 * Thin wrapper around `releasePayoutCore` — the same shared release flow
 * runs in auto-mode via the `invoice.paid` webhook and the
 * campaign-completed sweep (#100). Eligibility gates, FX quotes, Stripe
 * Transfer, self-billed invoice issuance, idempotency keys, and the
 * Transfer-succeeded-but-issuance-failed notification surface all live
 * in `releasePayoutCore`.
 *
 * Outcome translation:
 *   - `released`         → success, action returns transfer details.
 *   - `already_released` → success (returns existing transfer). Manual
 *     callers may re-click; idempotency keeps it safe.
 *   - `deferred`         → manual surfaces this as an ActionError because
 *     the admin should mark the campaign completed before releasing.
 *   - `ineligible`       → ActionError with the structured reason.
 *   - `issuance_failed`  → ActionError; `selfBillingStatus` is `failed`
 *     and the admin notification has already been emitted.
 */
export const adminReleaseSinglePayoutAction = adminActionClient
  .inputSchema(releaseSinglePayoutSchema)
  .action(async ({ parsedInput }) => {
    const result = await releasePayoutCore({ payoutId: parsedInput.payoutId });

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
        throw new ActionError(result.reason);
    }
  });
