/**
 * Self-billed invoice line-item description formatter.
 *
 * Per PRD #87 user story #23, the creator's bookkeeper must be able to
 * match a self-billed invoice line to the original engagement without
 * needing extra metadata. We achieve that by prefixing every line with
 * the campaign reference: `[<reference>] <description>`.
 *
 * The campaign reference falls back to the campaign id when no
 * `referenceId` is set (development/seed data) so the bracket is never
 * empty.
 */
export type CampaignForLineDescription = {
  id: string;
  referenceId?: string | null;
  name?: string | null;
};

export type LineItemForLineDescription = {
  description: string;
};

export function formatSelfBilledLineDescription(
  campaign: CampaignForLineDescription,
  lineItem: LineItemForLineDescription,
): string {
  const reference = (campaign.referenceId ?? campaign.id).trim();
  const description = lineItem.description.trim();
  return `[${reference}] ${description}`;
}
