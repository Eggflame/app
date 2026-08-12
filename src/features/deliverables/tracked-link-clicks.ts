export type TrackedLinkCounters = {
  clickCount: number;
  filteredClickCount: number;
};

/**
 * The single read path over a link's two counters. `clickCount` is the raw
 * total; `filteredClickCount` is the clicks that survived bot filtering, so
 * the excluded count is the difference, never a stored number.
 */
export type DeliverableClicks =
  | { tracked: false }
  | { tracked: true; clicks: number; excluded: number };

export function deliverableClicks(
  link: TrackedLinkCounters | null,
): DeliverableClicks {
  if (!link) return { tracked: false };
  return {
    tracked: true,
    clicks: link.filteredClickCount,
    excluded: link.clickCount - link.filteredClickCount,
  };
}

export function deliverableClicksLabel(clicks: DeliverableClicks): string {
  if (!clicks.tracked) return "not tracked";
  const counted = `${clicks.clicks} click${clicks.clicks === 1 ? "" : "s"}`;
  return clicks.excluded > 0
    ? `${counted}, ${clicks.excluded} excluded as bots`
    : counted;
}

export function campaignTotalClicks(rows: DeliverableClicks[]): number {
  return rows.reduce(
    (sum, clicks) => sum + (clicks.tracked ? clicks.clicks : 0),
    0,
  );
}
