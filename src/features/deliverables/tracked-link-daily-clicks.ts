import type { TrackedLinkCounters } from "./tracked-link-clicks";

export const DAILY_CLICKS_WINDOW_DAYS = 28;

export const UTC_DAY_MS = 24 * 60 * 60 * 1000;

export type DailyClicksRow = TrackedLinkCounters & { day: Date };

export type DailyClicks = { day: string; clicks: number; excluded: number };

export type FilteredDailyClicksRow = { day: Date; filteredClickCount: number };

export type FilteredDailyClicks = { day: string; clicks: number };

export function utcMidnight(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function utcDayKey(date: Date): string {
  return new Date(utcMidnight(date)).toISOString().slice(0, 10);
}

export function dailyClicksWindowStart(today: Date): Date {
  return new Date(
    utcMidnight(today) - (DAILY_CLICKS_WINDOW_DAYS - 1) * UTC_DAY_MS,
  );
}

export function fillDailyClicksForPeriod(
  rows: DailyClicksRow[],
  startDate: Date,
  endDate: Date,
): DailyClicks[] {
  const start = utcMidnight(startDate);
  const end = utcMidnight(endDate);
  if (end < start) return [];

  const byDay = new Map(rows.map((row) => [utcMidnight(row.day), row]));
  const totalDays = Math.round((end - start) / UTC_DAY_MS) + 1;
  return Array.from({ length: totalDays }, (_, index) => {
    const day = start + index * UTC_DAY_MS;
    const row = byDay.get(day);
    return {
      day: new Date(day).toISOString().slice(0, 10),
      clicks: row?.filteredClickCount ?? 0,
      excluded: row ? row.clickCount - row.filteredClickCount : 0,
    };
  });
}

export function fillFilteredDailyClicksForPeriod(
  rows: FilteredDailyClicksRow[],
  startDate: Date,
  endDate: Date,
): FilteredDailyClicks[] {
  const start = utcMidnight(startDate);
  const end = utcMidnight(endDate);
  if (end < start) return [];

  const byDay = new Map(rows.map((row) => [utcMidnight(row.day), row]));
  const totalDays = Math.round((end - start) / UTC_DAY_MS) + 1;
  return Array.from({ length: totalDays }, (_, index) => {
    const day = start + index * UTC_DAY_MS;
    const row = byDay.get(day);
    return {
      day: new Date(day).toISOString().slice(0, 10),
      clicks: row?.filteredClickCount ?? 0,
    };
  });
}

export function fillDailyClicks(
  rows: DailyClicksRow[],
  today: Date,
): DailyClicks[] {
  return fillDailyClicksForPeriod(rows, dailyClicksWindowStart(today), today);
}
