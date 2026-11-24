import type { ChannelPlatform } from "@/generated/prisma/enums";
import { utcDayStartMs } from "./invoices";

const DAY_MS = 24 * 60 * 60 * 1000;

export function brandGreetingFor(
  name: string,
  now: Date = new Date(),
  timeZone?: string,
): string {
  const hour = hourInTimeZone(now, timeZone);
  const period =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = name.trim().split(/\s+/)[0];
  if (!firstName || name.includes("@")) return period;
  return `${period}, ${firstName}`;
}

function hourInTimeZone(date: Date, timeZone?: string): number {
  if (timeZone) {
    try {
      const part = new Intl.DateTimeFormat("en-GB", {
        hour: "numeric",
        hourCycle: "h23",
        timeZone,
      })
        .formatToParts(date)
        .find((p) => p.type === "hour");
      if (part) return Number(part.value);
    } catch {
      // Fall back to UTC hour if the timezone cookie is invalid.
    }
  }
  return date.getUTCHours();
}

export function homeSummaryLine(
  activeCampaignCount: number,
  unpaidInvoiceCount: number,
): string {
  const parts: string[] = [];
  if (activeCampaignCount === 0) {
    parts.push("No campaigns are running right now.");
  } else {
    parts.push(
      activeCampaignCount === 1
        ? "1 campaign is running."
        : `${activeCampaignCount} campaigns are running.`,
    );
  }

  if (unpaidInvoiceCount > 0) {
    parts.push(
      unpaidInvoiceCount === 1
        ? "1 invoice is waiting for payment."
        : `${unpaidInvoiceCount} invoices are waiting for payment.`,
    );
  }

  return parts.join(" ");
}

export interface CampaignDayProgress {
  currentDay: number;
  totalDays: number;
}

export function campaignDayProgress(
  startDate: Date | null,
  endDate: Date | null,
  now: Date = new Date(),
): CampaignDayProgress | null {
  if (!startDate || !endDate) return null;
  const startMs = utcDayStartMs(startDate);
  const endMs = utcDayStartMs(endDate);
  const todayMs = utcDayStartMs(now);
  if (endMs < startMs) return null;
  if (todayMs < startMs || todayMs > endMs) return null;

  const totalDays = Math.round((endMs - startMs) / DAY_MS) + 1;
  const currentDay = Math.round((todayMs - startMs) / DAY_MS) + 1;
  return { currentDay, totalDays };
}

export function formatUtcShortDay(date: Date, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

export function formatCampaignPeriod(
  startDate: Date | null,
  endDate: Date | null,
  locale = "en-GB",
): string | null {
  if (!startDate || !endDate) return null;
  const sameYear = startDate.getUTCFullYear() === endDate.getUTCFullYear();
  const startFmt = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(startDate);
  const endFmt = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(endDate);
  return `${startFmt} – ${endFmt}`;
}

export interface SparklineDay {
  day: string;
  clicks: number;
  isFuture: boolean;
  isToday: boolean;
}

export function buildCampaignSparkline(
  startDate: Date | null,
  endDate: Date | null,
  dailyRows: { day: Date; filteredClickCount: number }[],
  now: Date = new Date(),
): SparklineDay[] {
  if (!startDate || !endDate) return [];
  const startMs = utcDayStartMs(startDate);
  const endMs = utcDayStartMs(endDate);
  if (endMs < startMs) return [];

  const todayMs = utcDayStartMs(now);
  const totalDays = Math.round((endMs - startMs) / DAY_MS) + 1;
  const clicksByDay = new Map<number, number>();
  for (const row of dailyRows) {
    const dayMs = utcDayStartMs(row.day);
    clicksByDay.set(
      dayMs,
      (clicksByDay.get(dayMs) ?? 0) + row.filteredClickCount,
    );
  }

  return Array.from({ length: totalDays }, (_, index) => {
    const dayMs = startMs + index * DAY_MS;
    const isFuture = dayMs > todayMs;
    const isToday = dayMs === todayMs;
    return {
      day: new Date(dayMs).toISOString().slice(0, 10),
      clicks: isFuture ? 0 : (clicksByDay.get(dayMs) ?? 0),
      isFuture,
      isToday,
    };
  });
}

export interface HomeCampaignSource {
  id: string;
  name: string;
  startDate: Date | null;
  endDate: Date | null;
  lineItems: {
    creator: { id: string; organization: { name: string } };
    deliverable: {
      id: string;
      publishedUrl: string | null;
      trackedLink: { id: string; filteredClickCount: number } | null;
    } | null;
  }[];
}

export interface HomeCampaignRow {
  id: string;
  name: string;
  startDate: Date | null;
  endDate: Date | null;
  dayProgress: CampaignDayProgress | null;
  creators: string[];
  publishedCount: number;
  totalPostsCount: number;
  hasTrackedLinks: boolean;
  totalClicks: number;
  sparkline: SparklineDay[];
}

export function toHomeCampaignRows(
  campaigns: HomeCampaignSource[],
  dailyRows: { trackedLinkId: string; day: Date; filteredClickCount: number }[],
  now: Date = new Date(),
): HomeCampaignRow[] {
  const rowsByLinkId = new Map<
    string,
    { day: Date; filteredClickCount: number }[]
  >();
  for (const row of dailyRows) {
    const bucket = rowsByLinkId.get(row.trackedLinkId) ?? [];
    bucket.push({ day: row.day, filteredClickCount: row.filteredClickCount });
    rowsByLinkId.set(row.trackedLinkId, bucket);
  }

  return campaigns.map((campaign) => {
    const creators: string[] = [];
    const seenCreators = new Set<string>();
    let publishedCount = 0;
    let totalPostsCount = 0;
    let hasTrackedLinks = false;
    let totalClicks = 0;
    const campaignDailyRows: { day: Date; filteredClickCount: number }[] = [];

    for (const item of campaign.lineItems) {
      if (!seenCreators.has(item.creator.id)) {
        seenCreators.add(item.creator.id);
        creators.push(item.creator.organization.name);
      }
      if (!item.deliverable) continue;
      totalPostsCount += 1;
      if (item.deliverable.publishedUrl) {
        publishedCount += 1;
      }
      const link = item.deliverable.trackedLink;
      if (link) {
        hasTrackedLinks = true;
        totalClicks += link.filteredClickCount;
        const linkDaily = rowsByLinkId.get(link.id);
        if (linkDaily) {
          campaignDailyRows.push(...linkDaily);
        }
      }
    }

    return {
      id: campaign.id,
      name: campaign.name,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      dayProgress: campaignDayProgress(
        campaign.startDate,
        campaign.endDate,
        now,
      ),
      creators,
      publishedCount,
      totalPostsCount,
      hasTrackedLinks,
      totalClicks,
      sparkline: hasTrackedLinks
        ? buildCampaignSparkline(
            campaign.startDate,
            campaign.endDate,
            campaignDailyRows,
            now,
          )
        : [],
    };
  });
}

export interface LatestPostSource {
  id: string;
  publishedUrl: string | null;
  publishedAt: Date | null;
  channel: { platform: ChannelPlatform } | null;
  trackedLink: { filteredClickCount: number } | null;
  lineItem: {
    creator: { organization: { name: string } };
    campaign: { id: string; name: string };
  };
}

export interface LatestPostRow {
  id: string;
  publishedAt: Date | null;
  publishedUrl: string | null;
  creatorName: string;
  platform: ChannelPlatform | null;
  campaignId: string;
  campaignName: string;
  clicks: number | null;
}

export function toLatestPostRows(posts: LatestPostSource[]): LatestPostRow[] {
  return posts.map((post) => ({
    id: post.id,
    publishedAt: post.publishedAt,
    publishedUrl: post.publishedUrl,
    creatorName: post.lineItem.creator.organization.name,
    platform: post.channel?.platform ?? null,
    campaignId: post.lineItem.campaign.id,
    campaignName: post.lineItem.campaign.name,
    clicks: post.trackedLink ? post.trackedLink.filteredClickCount : null,
  }));
}
