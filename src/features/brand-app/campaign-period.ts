import { utcMidnight } from "@/features/deliverables/tracked-link-daily-clicks";

export type CampaignChartPeriod = {
  start: Date;
  end: Date;
};

export function campaignChartPeriod(
  campaign: {
    status: string;
    activatedAt: Date | null;
    completedAt?: Date | null;
  },
  today: Date,
): CampaignChartPeriod | null {
  if (!campaign.activatedAt) return null;
  const startMs = utcMidnight(campaign.activatedAt);
  const endSource =
    campaign.status === "completed" && campaign.completedAt
      ? campaign.completedAt
      : today;
  const endMs = utcMidnight(endSource);
  if (endMs < startMs) return null;
  return { start: new Date(startMs), end: new Date(endMs) };
}

export function formatTargetDate(
  targetDate: Date | string | null,
  locale: string,
): string | null {
  if (!targetDate) return null;
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(targetDate));
}
