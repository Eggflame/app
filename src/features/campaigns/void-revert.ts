import {
  flipCampaignStatus,
  getCampaignForDraftInvoice,
  getCampaignWithInvoicesAndPayouts,
} from "@/features/campaigns/db";
import {
  ensureDraftInvoice,
  isStripeDraftInvoiceError,
} from "@/features/campaigns/draft-invoice";
import { deletePayoutsByCampaignId } from "@/features/payouts/db";
import {
  isPayoutReleased,
  storedTransferFacts,
} from "@/features/payouts/transfer-state";
import { logger } from "@/lib/logger";

export type VoidRevertResult =
  | { kind: "reverted" }
  | { kind: "skipped"; reason: string }
  | { kind: "failed"; reason: string };

/**
 * Returns an active campaign to draft once its brand invoice is voided, so the
 * lock message ("void the invoice to edit line items, fees, or reference ID")
 * is true. Called from both the `invoice.voided` webhook and the in-app void
 * action, always after the invoice mirror has been synced from Stripe.
 *
 * The voided Invoice row is kept as history; only the pending payouts that
 * never reached Stripe are removed, since re-activation seeds fresh ones from
 * the edited line items. A payout with a recorded transfer attempt is kept and
 * reused, so the release retry can still adopt its Transfer.
 * Deliverables, approvals, published URLs and tracked links are untouched.
 *
 * Idempotent by design: a campaign that is not active, or one that already has
 * a live (non-void) invoice, is a no-op. That second guard is what makes a
 * webhook redelivery safe after the campaign has been re-activated.
 */
export async function voidRevertCampaign(
  campaignId: string,
): Promise<VoidRevertResult> {
  const campaign = await getCampaignWithInvoicesAndPayouts(campaignId);

  if (!campaign) return { kind: "failed", reason: "Campaign not found" };

  if (campaign.status !== "active") {
    return {
      kind: "skipped",
      reason: `Campaign is ${campaign.status}, nothing to revert`,
    };
  }

  if (campaign.archivedAt) {
    logger.warn(
      { campaignId },
      "Campaign is archived, so it was not reverted to draft after its invoice was voided",
    );
    return {
      kind: "skipped",
      reason: "Campaign is archived. Unarchive it to revert it to draft.",
    };
  }

  if (
    campaign.payouts.some((payout) =>
      isPayoutReleased(storedTransferFacts(payout)),
    )
  ) {
    return {
      kind: "failed",
      reason:
        "A payout has already been released to a creator. Reverse the transfer in Stripe before returning this campaign to draft.",
    };
  }

  if (
    campaign.invoices.some((invoice) => invoice.stripeInvoiceStatus !== "void")
  ) {
    return {
      kind: "skipped",
      reason: "Campaign still has a live invoice",
    };
  }

  const attempted = campaign.payouts.filter(
    (payout) => payout.transferAttemptedAt && !payout.stripeTransferId,
  );
  if (attempted.length > 0) {
    logger.warn(
      { campaignId, payoutIds: attempted.map((payout) => payout.id) },
      "Kept payouts with an unrecorded transfer attempt while reverting a campaign to draft",
    );
  }

  if (campaign.payouts.length > 0) {
    await deletePayoutsByCampaignId(campaignId);
  }

  const flipped = await flipCampaignStatus(campaignId, "active", "draft");
  if (flipped === 0) {
    return {
      kind: "failed",
      reason:
        "Campaign status was changed by another request. Refresh and try again.",
    };
  }

  try {
    const draftCampaign = await getCampaignForDraftInvoice(campaignId);
    if (draftCampaign) {
      const ensured = await ensureDraftInvoice(draftCampaign);
      if (ensured.kind === "failed") {
        logger.warn(
          { campaignId, reason: ensured.reason },
          "Could not re-mint the draft invoice after reverting a campaign to draft",
        );
      }
    }
  } catch (error) {
    logger.warn(
      {
        campaignId,
        reason: isStripeDraftInvoiceError(error)
          ? error.message
          : String(error),
      },
      "Could not re-mint the draft invoice after reverting a campaign to draft",
    );
  }

  logger.info(
    { campaignId, payoutCount: campaign.payouts.length },
    "Campaign reverted to draft after its invoice was voided",
  );
  return { kind: "reverted" };
}
