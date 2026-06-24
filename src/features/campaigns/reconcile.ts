import {
  flipCampaignStatus,
  getCampaignReconciliationContext,
} from "@/features/campaigns/db";
import { isCampaignComplete } from "@/features/campaigns/status";
import { getPaidInvoiceForCampaign } from "@/features/invoices/db";
import {
  type ReleasePayoutResult,
  releasePayout,
} from "@/features/payouts/release-payout";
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
 * deliverable is approved and the invoice is paid. Manual-mode payouts are left
 * releasable but never auto-released.
 */
export async function reconcileCampaign(campaignId: string): Promise<void> {
  const context = await getCampaignReconciliationContext(campaignId);
  if (!context) {
    logger.warn({ campaignId }, "reconcileCampaign: campaign not found");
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

  if (
    context.status === "active" &&
    isCampaignComplete({ deliverableStatuses, invoicePaid })
  ) {
    const flipped = await flipCampaignStatus(campaignId, "active", "completed");
    if (flipped > 0) {
      logger.info(
        { campaignId },
        "Campaign auto-completed: all deliverables approved and invoice paid",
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
    } catch (error) {
      logger.error(
        { error, payoutId: payout.id, campaignId },
        "Auto-release threw unexpectedly; continuing with remaining payouts",
      );
    }
  }
}

function logReleaseResult(result: ReleasePayoutResult, campaignId: string) {
  switch (result.kind) {
    case "released":
      logger.info(
        {
          payoutId: result.payoutId,
          transferId: result.transferId,
          campaignId,
        },
        "Automatic payout released to creator",
      );
      break;
    case "already_released":
      logger.info(
        { payoutId: result.payoutId },
        "Auto-release skipped: payout already released",
      );
      break;
    case "deferred":
      logger.info(
        { payoutId: result.payoutId, reason: result.reason },
        "Auto-release deferred",
      );
      break;
    case "ineligible":
      logger.warn(
        { payoutId: result.payoutId, reason: result.reason },
        "Auto-release skipped: payout ineligible",
      );
      break;
    case "issuance_failed":
      logger.error(
        {
          payoutId: result.payoutId,
          transferId: result.transferId,
          reason: result.reason,
        },
        "Auto-release: Transfer succeeded but self-billed invoice issuance failed",
      );
      break;
    case "transfer_failed":
      logger.error(
        { payoutId: result.payoutId, reason: result.reason },
        "Auto-release: Stripe Transfer creation failed",
      );
      break;
  }
}
