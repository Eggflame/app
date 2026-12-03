export const CampaignStatus = {
  draft: "draft",
  active: "active",
  completed: "completed",
  cancelled: "cancelled",
} as const;

export type CampaignStatus =
  (typeof CampaignStatus)[keyof typeof CampaignStatus];

export const VALID_TRANSITIONS: Record<
  CampaignStatus,
  readonly CampaignStatus[]
> = {
  // Draft campaigns are deleted (adminDeleteCampaignAction), not cancelled —
  // there is no invoice or payout to unwind and no audit trail worth keeping.
  [CampaignStatus.draft]: [CampaignStatus.active],
  // `completed` is auto-derived by reconcileCampaign, never a manual transition.
  // `active -> draft` is deliberately absent: it is not an admin-chosen
  // transition but a consequence of voiding the invoice, driven by
  // voidRevertCampaign through the guarded flip (which does not consult this
  // map). Listing it here would let the generic transition action accept a
  // status change it cannot carry out.
  [CampaignStatus.active]: [CampaignStatus.cancelled],
  [CampaignStatus.completed]: [],
  [CampaignStatus.cancelled]: [],
};

export function canTransition(
  from: CampaignStatus,
  to: CampaignStatus,
): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

export function getNextStatuses(
  current: CampaignStatus,
): readonly CampaignStatus[] {
  return VALID_TRANSITIONS[current];
}

/**
 * Auto-completion rollup: a campaign is `completed` only once every deliverable
 * is approved, the brand invoice is paid, AND every payout is
 * released (a recorded transfer that is not fully reversed). A campaign with no deliverables never completes (line items,
 * and therefore deliverables and payouts, are required to activate, so the
 * empty case only arises for malformed data).
 */
export function isCampaignComplete(input: {
  deliverableStatuses: string[];
  invoicePaid: boolean;
  lineItemPayoutsReleased: boolean[][];
}): boolean {
  if (!input.invoicePaid) return false;
  if (input.deliverableStatuses.length === 0) return false;
  if (!input.deliverableStatuses.every((status) => status === "approved")) {
    return false;
  }
  if (input.lineItemPayoutsReleased.length === 0) return false;
  return input.lineItemPayoutsReleased.every(
    (released) => released.length > 0 && released.every(Boolean),
  );
}

const INVOICEABLE_STATUSES = new Set<string>([
  CampaignStatus.active,
  CampaignStatus.completed,
]);

/** Campaigns whose status allows an invoice to exist (active or completed). */
export function invoiceableCampaigns<T extends { status: string }>(
  campaigns: T[],
): T[] {
  return campaigns.filter((c) => INVOICEABLE_STATUSES.has(c.status));
}
