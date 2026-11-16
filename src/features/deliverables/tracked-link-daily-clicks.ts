import type { TrackedLinkCounters } from "./tracked-link-clicks";

export const DAILY_CLICKS_WINDOW_DAYS = 28;

const DAY_MS = 24 * 60 * 60 * 1000;

export type DailyClicksRow = TrackedLinkCounters & { day: Date };

export type DailyClicks = { day: string; clicks: number; excluded: number };

function utcMidnight(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function dailyClicksWindowStart(today: Date): Date {
  return new Date(utcMidnight(today) - (DAILY_CLICKS_WINDOW_DAYS - 1) * DAY_MS);
}

export function fillDailyClicks(
  rows: DailyClicksRow[],
  today: Date,
): DailyClicks[] {
  const byDay = new Map(rows.map((row) => [utcMidnight(row.day), row]));
  const start = dailyClicksWindowStart(today).getTime();
  return Array.from({ length: DAILY_CLICKS_WINDOW_DAYS }, (_, index) => {
    const day = start + index * DAY_MS;
    const row = byDay.get(day);
    return {
      day: new Date(day).toISOString().slice(0, 10),
      clicks: row?.filteredClickCount ?? 0,
      excluded: row ? row.clickCount - row.filteredClickCount : 0,
    };
  });
}
