export const LOCKED_CAMPAIGN_MESSAGE =
  "This campaign is cancelled or archived. Only the internal notes can be edited.";

export function lockedReleaseMessage(campaign: { status: string }): string {
  return campaign.status === "cancelled"
    ? "This campaign is cancelled. Payouts can't be released."
    : "This campaign is archived. Unarchive it to release payouts.";
}

export function isCampaignLocked(campaign: {
  status: string;
  archivedAt?: Date | null;
}): boolean {
  return campaign.status === "cancelled" || campaign.archivedAt != null;
}
