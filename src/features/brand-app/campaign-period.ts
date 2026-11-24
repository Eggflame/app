import {
  UTC_DAY_MS,
  utcMidnight,
} from "@/features/deliverables/tracked-link-daily-clicks";

export type CampaignDayProgress = {
  currentDay: number;
  totalDays: number;
};

export function campaignDayProgress(
  startDate: Date | null,
  endDate: Date | null,
  today: Date,
): CampaignDayProgress | null {
  if (!startDate || !endDate) return null;
  const startMs = utcMidnight(startDate);
  const endMs = utcMidnight(endDate);
  if (endMs < startMs) return null;

  const todayMs = utcMidnight(today);
  const totalDays = Math.round((endMs - startMs) / UTC_DAY_MS) + 1;
  const currentDay = Math.round((todayMs - startMs) / UTC_DAY_MS) + 1;
  if (currentDay < 1 || currentDay > totalDays) return null;

  return { currentDay, totalDays };
}

export function formatCampaignPeriod(
  startDate: Date | string | null,
  endDate: Date | string | null,
  locale: string,
): string | null {
  if (!startDate || !endDate) return null;
  const start = new Date(startDate);
  const end = new Date(endDate);
  const startMs = utcMidnight(start);
  const endMs = utcMidnight(end);
  if (endMs < startMs) return null;

  const fullFmt = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  if (startMs === endMs) {
    return fullFmt.format(start);
  }

  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  if (sameYear) {
    const startFmt = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    return `${startFmt.format(start)} – ${fullFmt.format(end)}`;
  }

  return `${fullFmt.format(start)} – ${fullFmt.format(end)}`;
}
