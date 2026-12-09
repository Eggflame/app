import {
  flipCampaignStatus,
  getCampaignReconciliationContext,
} from "@/features/campaigns/db";
import { isCampaignComplete } from "@/features/campaigns/status";
import { getPaidInvoiceForCampaign } from "@/features/invoices/db";
import {
  hasTransfer,
  logReleaseResult,
  releasePayout,
} from "@/features/payouts/release-payout";
import {
  isPayoutReleased,
  storedTransferFacts,
} from "@/features/payouts/transfer-state";
import { logger } from "@/lib/logger";

type ReconciliationContext = NonNullable<
  Awaited<ReturnType<typeof getCampaignReconciliationContext>>
>;
type LineItem = ReconciliationContext["lineItems"][number];

/**
 * Idempotent coordinator invoked on both deliverable approval and `invoice.paid`,
 * so auto-release and auto-completion converge to the same end-state regardless
 * of which event arrives last. Re-reads current state on every call, releases
 * each ready auto-mode payout through the idempotent `releasePayout` (a no-op on
 * already-released payouts), then flips `active → completed` once every
 * deliverable is approved, the invoice is paid, and every line item has a payout and every
 * payout (auto or manual) is released, meaning a recorded transfer that is not fully reversed. A release just made in this same call
 * counts immediately, so the last payout to release also completes the
 * campaign. Manual-mode payouts are left releasable but never auto-released.
 */
export async function reconcileCampaign(campaignId: string): Promise<void> {
  const context = await getCampaignReconciliationContext(campaignId);
  if (!context) {
    logger.warn({ campaignId }, "reconcileCampaign: campaign not found");
    return;
  }

  if (context.archivedAt) {
    logger.info(
      { campaignId },
      "reconcileCampaign: campaign is archived, skipping auto-release and auto-completion",
    );
    return;
  }

  const invoicePaid = Boolean(await getPaidInvoiceForCampaign(campaignId));

  if (invoicePaid) {
    for (const lineItem of context.lineItems) {
      await releaseReadyAutoPayouts(lineItem, campaignId);
    }
  }

  const deliverableStatuses = context.lineItems.map(
    (lineItem) => lineItem.deliverable?.status ?? "pending",
  );
  const lineItemPayoutsReleased = context.lineItems.map((lineItem) =>
    lineItem.payouts.map((payout) =>
      isPayoutReleased(storedTransferFacts(payout)),
    ),
  );

  if (
    context.status === "active" &&
    isCampaignComplete({
      deliverableStatuses,
      invoicePaid,
      lineItemPayoutsReleased,
    })
  ) {
    const flipped = await flipCampaignStatus(campaignId, "active", "completed");
    if (flipped > 0) {
      logger.info(
        { campaignId },
        "Campaign auto-completed: all deliverables approved, invoice paid, and every payout released",
      );
    }
  }
}

/** Releases the line item's auto-mode payouts once its deliverable is approved. */
async function releaseReadyAutoPayouts(lineItem: LineItem, campaignId: string) {
  if (lineItem.deliverable?.status !== "approved") return;
  if (lineItem.creator?.payoutMode !== "auto") return;

  for (const payout of lineItem.payouts) {
    if (payout.stripeTransferId) continue;
    try {
      const result = await releasePayout({ payoutId: payout.id });
      logReleaseResult(result, campaignId);
      if (hasTransfer(result)) {
        payout.stripeTransferId = result.transferId;
      }
    } catch (error) {
      logger.error(
        { error, payoutId: payout.id, campaignId },
        "Auto-release threw unexpectedly; continuing with remaining payouts",
      );
    }
  }
}
