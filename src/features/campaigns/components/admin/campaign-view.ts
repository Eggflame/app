export type CampaignView = "current" | "archived";

export const DEFAULT_CAMPAIGN_VIEW: CampaignView = "current";

export function parseCampaignView(value: unknown): CampaignView | null {
  return value === "current" || value === "archived" ? value : null;
}

export function resolveCampaignView(
  urlValue: string | null,
  storedValue: string | null,
): CampaignView {
  return (
    parseCampaignView(urlValue) ??
    parseCampaignView(storedValue) ??
    DEFAULT_CAMPAIGN_VIEW
  );
}

export function filterCampaignsByView<T extends { archived: boolean }>(
  rows: T[],
  view: CampaignView,
): T[] {
  const archived = view === "archived";
  return rows.filter((row) => row.archived === archived);
}
