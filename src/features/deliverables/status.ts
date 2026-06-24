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

/** Un-approval freezes once any payout transfer for the line item has fired. */
export function canUnapprove(input: {
  payoutTransferId: string | null;
}): boolean {
  return input.payoutTransferId === null;
}

export function canEditDescription(input: { status: string }): boolean {
  return input.status === DeliverableStatus.pending;
}
