export const ARCHIVED_DISPLAY_STATUS = "archived";

export function campaignDisplayStatus<TStatus extends string>(campaign: {
  status: TStatus;
  archived?: boolean;
}): TStatus | typeof ARCHIVED_DISPLAY_STATUS {
  return campaign.archived ? ARCHIVED_DISPLAY_STATUS : campaign.status;
}
