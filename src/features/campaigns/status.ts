export const CampaignStatus = {
  draft: "draft",
  confirmed: "confirmed",
  active: "active",
  completed: "completed",
} as const;

export type CampaignStatus =
  (typeof CampaignStatus)[keyof typeof CampaignStatus];

export const VALID_TRANSITIONS: Record<CampaignStatus, CampaignStatus[]> = {
  [CampaignStatus.draft]: [CampaignStatus.confirmed],
  [CampaignStatus.confirmed]: [CampaignStatus.active],
  [CampaignStatus.active]: [CampaignStatus.completed],
  [CampaignStatus.completed]: [],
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
