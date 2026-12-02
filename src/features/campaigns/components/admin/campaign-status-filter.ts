import type { ColumnFiltersState } from "@tanstack/react-table";

import {
  ARCHIVED_DISPLAY_STATUS,
  campaignDisplayStatus,
} from "@/features/campaigns/display-status";

export const STATUS_COLUMN_ID = "status";

type FilterableCampaign = { status: string; archived: boolean };

export function matchesCampaignStatusFilter(
  campaign: FilterableCampaign,
  selected: readonly string[],
): boolean {
  if (selected.length === 0) return !campaign.archived;
  return selected.includes(campaignDisplayStatus(campaign));
}

export function selectedCampaignStatuses(
  columnFilters: ColumnFiltersState,
): string[] {
  const value = columnFilters.find(
    (filter) => filter.id === STATUS_COLUMN_ID,
  )?.value;
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function filterCampaignsByStatus<T extends FilterableCampaign>(
  campaigns: readonly T[],
  columnFilters: ColumnFiltersState,
): T[] {
  const selected = selectedCampaignStatuses(columnFilters);
  return campaigns.filter((campaign) =>
    matchesCampaignStatusFilter(campaign, selected),
  );
}

export function isArchivedOnlyFilter(
  columnFilters: ColumnFiltersState,
): boolean {
  const selected = selectedCampaignStatuses(columnFilters);
  return (
    columnFilters.length === 1 &&
    selected.length === 1 &&
    selected[0] === ARCHIVED_DISPLAY_STATUS
  );
}
