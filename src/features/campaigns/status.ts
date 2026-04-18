export const CampaignStatus = {
  draft: "draft",
  active: "active",
  completed: "completed",
  cancelled: "cancelled",
} as const;

export type CampaignStatus =
  (typeof CampaignStatus)[keyof typeof CampaignStatus];

export const VALID_TRANSITIONS: Record<CampaignStatus, CampaignStatus[]> = {
  [CampaignStatus.draft]: [CampaignStatus.active, CampaignStatus.cancelled],
  [CampaignStatus.active]: [CampaignStatus.completed, CampaignStatus.cancelled],
  [CampaignStatus.completed]: [],
  [CampaignStatus.cancelled]: [],
};

export function canTransition(
  from: CampaignStatus,
  to: CampaignStatus,
): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

export function getNextStatuses(current: CampaignStatus): CampaignStatus[] {
  return VALID_TRANSITIONS[current];
}
