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
    deadlines?: ReadonlyArray<Date | null | undefined>;
  },
  today: Date,
): CampaignChartPeriod | null {
  if (!campaign.activatedAt) return null;
  const startMs = utcMidnight(campaign.activatedAt);

  let endMs: number;
  if (campaign.status === "completed" && campaign.completedAt) {
    endMs = utcMidnight(campaign.completedAt);
  } else {
    endMs = utcMidnight(today);
    for (const deadline of campaign.deadlines ?? []) {
      if (!deadline) continue;
      const deadlineMs = utcMidnight(deadline);
      if (deadlineMs > endMs) {
        endMs = deadlineMs;
      }
    }
  }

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
