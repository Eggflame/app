// Format is `[<reference>] <description>` so the creator's bookkeeper can match
// the line back to the original engagement. Falls back to campaign id when no referenceId is set.
export type CampaignForLineDescription = {
  id: string;
  referenceId?: string | null;
  name: string;
};

export type LineItemForLineDescription = {
  description: string;
};

export function formatSelfBilledLineDescription(
  campaign: CampaignForLineDescription,
  lineItem: LineItemForLineDescription,
): string {
  const reference = campaign.name.trim();
  const description = lineItem.description.trim();
  return `[${reference}] ${description}`;
}
