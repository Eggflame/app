export const LOCKED_CAMPAIGN_MESSAGE =
  "This campaign is cancelled or archived. Only the internal notes can be edited.";

export function isCampaignLocked(campaign: {
  status: string;
  archivedAt?: Date | null;
}): boolean {
  return campaign.status === "cancelled" || campaign.archivedAt != null;
}
