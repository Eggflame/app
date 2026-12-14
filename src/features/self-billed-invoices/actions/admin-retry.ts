"use server";

import { getPayoutSelfBillingState } from "@/features/payouts/db";
import {
  isTransferFullyReversed,
  storedTransferFacts,
} from "@/features/payouts/transfer-state";
import {
  issueForPayout,
  SelfBillingInFlightError,
} from "@/features/self-billed-invoices/issue-for-payout";
import { retrySelfBilledInvoiceSchema } from "@/features/self-billed-invoices/schemas";
import { logger } from "@/lib/logger";
import { ActionError, adminActionClient } from "@/lib/safe-action";

// See docs/domain/self-billed-invoices.md § Failure recovery

/**
 * Retry self-billed invoice issuance for a payout whose Transfer succeeded but
 * invoice step failed. Pre-checks the retry-specific gate (`selfBillingStatus
 * === "failed"`) for a clear admin-facing message, then delegates the actual
 * load + issuance + status flip + transfer tag to `issueForPayout`.
 */
export const adminRetrySelfBilledInvoiceAction = adminActionClient
  .inputSchema(retrySelfBilledInvoiceSchema)
  .action(async ({ parsedInput }) => {
    const { payoutId } = parsedInput;

    const payout = await getPayoutSelfBillingState(payoutId);

    if (!payout) {
      throw new ActionError("Payout not found");
    }
    if (!payout.stripeTransferId) {
      throw new ActionError(
        "Cannot retry: this payout has no successful Transfer yet",
      );
    }
    if (isTransferFullyReversed(storedTransferFacts(payout))) {
      throw new ActionError(
        "Cannot retry: Stripe reversed this transfer, so no self-billed invoice is due",
      );
    }
    if (payout.selfBillingStatus !== "failed") {
      throw new ActionError(
        `Cannot retry: self-billing status is "${payout.selfBillingStatus}", not "failed"`,
      );
    }

    try {
      await issueForPayout({ payoutId });
      logger.info(
        { payoutId },
        "Retry: self-billed invoice issued successfully",
      );
      return { payoutId, status: "issued" as const };
    } catch (error) {
      if (error instanceof SelfBillingInFlightError) {
        throw new ActionError(
          "The self-billed invoice is already being issued. Try again in a moment.",
        );
      }
      logger.error(
        { error, payoutId },
        "Retry: self-billed invoice issuance failed again",
      );
      // Leave status as "failed" so the row remains retryable.
      throw new ActionError(
        "Retry failed: the self-billed invoice could not be issued. Check Stripe and try again.",
      );
    }
  });
