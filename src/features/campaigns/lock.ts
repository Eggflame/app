export const LOCKED_CAMPAIGN_MESSAGE =
  "This campaign is cancelled or archived. Only the internal notes can be edited.";

export const LOCKED_CAMPAIGN_RELEASE_MESSAGE =
  "Unarchive this campaign to release payouts.";

export function isCampaignLocked(campaign: {
  status: string;
  archivedAt?: Date | null;
}): boolean {
  return campaign.status === "cancelled" || campaign.archivedAt != null;
}
