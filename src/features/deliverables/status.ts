import { CampaignStatus } from "@/features/campaigns/status";

export const DeliverableStatus = {
  pending: "pending",
  approved: "approved",
} as const;

export type DeliverableStatus =
  (typeof DeliverableStatus)[keyof typeof DeliverableStatus];

export function canApprove(input: { campaignStatus: string }): boolean {
  return input.campaignStatus === CampaignStatus.active;
}

export function canMarkPublished(input: { campaignStatus: string }): boolean {
  return (
    input.campaignStatus === CampaignStatus.active ||
    input.campaignStatus === CampaignStatus.completed
  );
}

/** Un-approval freezes once a payout transfer for the line item was attempted: money may have moved. */
export function canUnapprove(input: {
  payoutTransferId: string | null;
  transferAttempted: boolean;
}): boolean {
  return input.payoutTransferId === null && !input.transferAttempted;
}

/**
 * Backfill rule for line items created before the Deliverable model. Completed
 * campaigns inherit `approved` so historical records stay self-consistent; every
 * other state (draft/active/cancelled) starts `pending` so the fail-closed payout
 * gate never auto-releases on deploy — active campaigns stay human-in-the-loop.
 */
export function backfillDeliverableStatus(
  campaignStatus: string,
): DeliverableStatus {
  return campaignStatus === CampaignStatus.completed
    ? DeliverableStatus.approved
    : DeliverableStatus.pending;
}
