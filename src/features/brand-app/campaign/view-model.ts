import { dailyClicksScaleMax } from "@/features/deliverables/components/daily-clicks-scale";
import {
  fillFilteredDailyClicksForPeriod,
  UTC_DAY_MS,
  utcDayKey,
  utcMidnight,
} from "@/features/deliverables/tracked-link-daily-clicks";
import type { ChannelPlatform } from "@/generated/prisma/enums";
import type { BrandCampaignDetailData, BrandCampaignListItem } from "./db";

export const DELIVERABLE_PALETTE = [
  "oklch(0.70 0.14 235)",
  "oklch(0.72 0.13 185)",
  "oklch(0.70 0.14 295)",
  "oklch(0.79 0.12 88)",
  "oklch(0.72 0.14 345)",
  "oklch(0.68 0.13 275)",
  "oklch(0.76 0.13 125)",
  "oklch(0.74 0.11 210)",
] as const;

export const CHANNEL_LABELS: Record<ChannelPlatform, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  twitter: "X",
  substack: "Substack",
  linkedin: "LinkedIn",
  other: "Other",
};

export function deliverableColor(index: number): string {
  return DELIVERABLE_PALETTE[index % DELIVERABLE_PALETTE.length];
}

export type BrandPostStatus = "published" | "in_progress";

export function isDeliverablePublished(
  publishedUrl: string | null | undefined,
): boolean {
  return typeof publishedUrl === "string" && publishedUrl.trim().length > 0;
}

export function deliverableBrandStatus(
  publishedUrl: string | null | undefined,
): BrandPostStatus {
  return isDeliverablePublished(publishedUrl) ? "published" : "in_progress";
}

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

export type PostsPublishedCount = {
  published: number;
  total: number;
};

export function countPublishedPosts(
  deliverables: ReadonlyArray<{ publishedUrl: string | null | undefined }>,
): PostsPublishedCount {
  let published = 0;
  for (const item of deliverables) {
    if (isDeliverablePublished(item.publishedUrl)) {
      published += 1;
    }
  }
  return { published, total: deliverables.length };
}

export type BrandInvoiceNotice = {
  status: "open" | "overdue";
  dueDateIso: string | null;
  amountDueCents: number | null;
  currency: string;
  hostedUrl: string | null;
};

export function isBrandInvoiceOverdue(
  status: string | null,
  dueDate: Date | null,
  today: Date,
): boolean {
  return (
    status === "open" &&
    dueDate !== null &&
    utcMidnight(dueDate) < utcMidnight(today)
  );
}

export function deriveCampaignInvoiceNotice(
  invoice: {
    stripeInvoiceStatus: string | null;
    stripeInvoiceAmountDue: number | null;
    stripeInvoiceDueDate: Date | null;
    stripeInvoiceHostedUrl: string | null;
    stripeInvoiceCurrency: string | null;
    currency: string;
  } | null,
  fallbackCurrency: string,
  today: Date,
): BrandInvoiceNotice | null {
  if (!invoice || invoice.stripeInvoiceStatus !== "open") return null;
  const overdue = isBrandInvoiceOverdue(
    invoice.stripeInvoiceStatus,
    invoice.stripeInvoiceDueDate,
    today,
  );
  return {
    status: overdue ? "overdue" : "open",
    dueDateIso: invoice.stripeInvoiceDueDate?.toISOString() ?? null,
    amountDueCents: invoice.stripeInvoiceAmountDue,
    currency: (
      invoice.stripeInvoiceCurrency ??
      invoice.currency ??
      fallbackCurrency
    ).toUpperCase(),
    hostedUrl: invoice.stripeInvoiceHostedUrl,
  };
}

export type BrandPostSortColumn = "creator" | "publishedAt" | "clicks";
export type SortDirection = "asc" | "desc";

export type BrandPostSort = {
  column: BrandPostSortColumn;
  direction: SortDirection;
};

export const DEFAULT_POST_SORT: BrandPostSort = {
  column: "publishedAt",
  direction: "asc",
};

export function nextPostSort(
  current: BrandPostSort,
  clicked: BrandPostSortColumn,
): BrandPostSort {
  if (current.column === clicked) {
    return {
      column: clicked,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }
  return {
    column: clicked,
    direction: clicked === "clicks" ? "desc" : "asc",
  };
}

export type BrandPostRow = {
  id: string;
  creatorName: string;
  channel: ChannelPlatform | null;
  channelLabel: string | null;
  label: string;
  status: BrandPostStatus;
  publishedAtIso: string | null;
  publishedUrl: string | null;
  clicks: number | null;
  color: string | null;
  brief: string;
  trackedLinkDestination: string | null;
};

function comparePublishDateAscMissingLast(
  aIso: string | null,
  bIso: string | null,
): number {
  if (aIso === null && bIso === null) return 0;
  if (aIso === null) return 1;
  if (bIso === null) return -1;
  return new Date(aIso).getTime() - new Date(bIso).getTime();
}

export function sortBrandPosts<
  T extends Pick<BrandPostRow, "creatorName" | "publishedAtIso" | "clicks">,
>(posts: readonly T[], sort: BrandPostSort): T[] {
  const factor = sort.direction === "asc" ? 1 : -1;
  return [...posts].sort((a, b) => {
    let primary = 0;

    if (sort.column === "creator") {
      primary =
        a.creatorName.localeCompare(b.creatorName, undefined, {
          sensitivity: "base",
        }) * factor;
    } else if (sort.column === "publishedAt") {
      if (a.publishedAtIso === null && b.publishedAtIso === null) {
        primary = 0;
      } else if (a.publishedAtIso === null) {
        return 1;
      } else if (b.publishedAtIso === null) {
        return -1;
      } else {
        primary =
          (new Date(a.publishedAtIso).getTime() -
            new Date(b.publishedAtIso).getTime()) *
          factor;
      }
    } else if (sort.column === "clicks") {
      if (a.clicks === null && b.clicks === null) {
        primary = 0;
      } else if (a.clicks === null) {
        return 1;
      } else if (b.clicks === null) {
        return -1;
      } else {
        primary = (a.clicks - b.clicks) * factor;
      }
    }

    if (primary !== 0) return primary;
    return comparePublishDateAscMissingLast(a.publishedAtIso, b.publishedAtIso);
  });
}

export type TrackedDeliverableSeries = {
  id: string;
  creatorName: string;
  channel: ChannelPlatform | null;
  label: string;
  color: string;
  totalClicks: number;
  isPublished: boolean;
  publishedDay: string | null;
};

export type UntrackedDeliverableNote = {
  id: string;
  label: string;
};

export type PublishMarker = {
  deliverableId: string;
  label: string;
  color: string | null;
};

export type BrandChartDay = {
  day: string;
  isToday: boolean;
  isFuture: boolean;
  clicksByDeliverable: Record<string, number>;
  publishedMarkers: PublishMarker[];
};

export type BrandCampaignViewModel = {
  id: string;
  name: string;
  status: string;
  startDateIso: string | null;
  endDateIso: string | null;
  todayDay: string;
  dayProgress: CampaignDayProgress | null;
  invoiceNotice: BrandInvoiceNotice | null;
  campaignTotal: {
    amountDueCents: number | null;
    currency: string;
  };
  postsPublished: PostsPublishedCount;
  trackedDeliverables: TrackedDeliverableSeries[];
  untrackedDeliverables: UntrackedDeliverableNote[];
  chartDays: BrandChartDay[];
  posts: BrandPostRow[];
};

export function deliverableDisplayLabel(
  creatorName: string,
  channel: ChannelPlatform | null,
): string {
  return channel ? `${creatorName}, ${CHANNEL_LABELS[channel]}` : creatorName;
}

export function buildBrandCampaignViewModel(
  detail: BrandCampaignDetailData,
  today: Date = new Date(),
): BrandCampaignViewModel {
  const { campaign, dailyClicks } = detail;
  const liveInvoice = campaign.invoices[0] ?? null;
  const todayMs = utcMidnight(today);
  const todayDay = utcDayKey(today);

  type RawDeliverable = {
    id: string;
    creatorName: string;
    channel: ChannelPlatform | null;
    label: string;
    publishedUrl: string | null;
    publishedAt: Date | null;
    isPublished: boolean;
    brief: string;
    trackedLinkId: string | null;
    trackedLinkDestination: string | null;
    filteredClickCount: number | null;
    originalIndex: number;
  };

  const rawDeliverables: RawDeliverable[] = campaign.lineItems.map(
    (item, index) => {
      const deliverable = item.deliverable;
      const creatorName = item.creator.organization.name;
      const channel = deliverable?.channel?.platform ?? null;
      const publishedUrl = deliverable?.publishedUrl ?? null;
      const trackedLink = deliverable?.trackedLink ?? null;
      return {
        id: deliverable?.id ?? item.id,
        creatorName,
        channel,
        label: deliverableDisplayLabel(creatorName, channel),
        publishedUrl,
        publishedAt: deliverable?.publishedAt ?? null,
        isPublished: isDeliverablePublished(publishedUrl),
        brief: deliverable?.description ?? "",
        trackedLinkId: trackedLink?.id ?? null,
        trackedLinkDestination: trackedLink?.destinationUrl ?? null,
        filteredClickCount: trackedLink ? trackedLink.filteredClickCount : null,
        originalIndex: index,
      };
    },
  );

  // Stack order: published deliverables earliest first, then published without date,
  // then unpublished tracked deliverables last, preserving original order on ties.
  const trackedRaw = rawDeliverables
    .filter((d) => d.trackedLinkId !== null)
    .sort((a, b) => {
      if (a.isPublished !== b.isPublished) {
        return a.isPublished ? -1 : 1;
      }
      if (a.isPublished && b.isPublished) {
        const aTime = a.publishedAt?.getTime() ?? Number.POSITIVE_INFINITY;
        const bTime = b.publishedAt?.getTime() ?? Number.POSITIVE_INFINITY;
        if (aTime !== bTime) return aTime - bTime;
      }
      return a.originalIndex - b.originalIndex;
    });

  const colorByDeliverableId = new Map<string, string>();
  const trackedDeliverables: TrackedDeliverableSeries[] = trackedRaw.map(
    (item, index) => {
      const color = deliverableColor(index);
      colorByDeliverableId.set(item.id, color);
      return {
        id: item.id,
        creatorName: item.creatorName,
        channel: item.channel,
        label: item.label,
        color,
        totalClicks: item.filteredClickCount ?? 0,
        isPublished: item.isPublished,
        publishedDay:
          item.isPublished && item.publishedAt
            ? utcDayKey(item.publishedAt)
            : null,
      };
    },
  );

  const untrackedDeliverables: UntrackedDeliverableNote[] = rawDeliverables
    .filter((d) => d.trackedLinkId === null)
    .map((d) => ({ id: d.id, label: d.label }));

  const posts: BrandPostRow[] = rawDeliverables.map((item) => ({
    id: item.id,
    creatorName: item.creatorName,
    channel: item.channel,
    channelLabel: item.channel ? CHANNEL_LABELS[item.channel] : null,
    label: item.label,
    status: deliverableBrandStatus(item.publishedUrl),
    publishedAtIso: item.publishedAt?.toISOString() ?? null,
    publishedUrl: item.publishedUrl,
    clicks: item.filteredClickCount,
    color: colorByDeliverableId.get(item.id) ?? null,
    brief: item.brief,
    trackedLinkDestination: item.trackedLinkDestination,
  }));

  const chartDays: BrandChartDay[] = [];
  const hasValidPeriod =
    campaign.startDate !== null &&
    campaign.endDate !== null &&
    utcMidnight(campaign.endDate) >= utcMidnight(campaign.startDate);

  if (trackedDeliverables.length > 0 && hasValidPeriod) {
    const startDate = campaign.startDate as Date;
    const endDate = campaign.endDate as Date;

    const rowsByLinkId = new Map<
      string,
      Array<{ day: Date; filteredClickCount: number }>
    >();
    for (const row of dailyClicks) {
      const list = rowsByLinkId.get(row.trackedLinkId);
      if (list) {
        list.push({ day: row.day, filteredClickCount: row.filteredClickCount });
      } else {
        rowsByLinkId.set(row.trackedLinkId, [
          { day: row.day, filteredClickCount: row.filteredClickCount },
        ]);
      }
    }

    const filledByDeliverableId = new Map<string, Map<string, number>>();
    for (const item of trackedRaw) {
      const linkId = item.trackedLinkId as string;
      const filled = fillFilteredDailyClicksForPeriod(
        rowsByLinkId.get(linkId) ?? [],
        startDate,
        endDate,
      );
      filledByDeliverableId.set(
        item.id,
        new Map(filled.map((entry) => [entry.day, entry.clicks])),
      );
    }

    const markersByDay = new Map<string, PublishMarker[]>();
    for (const item of rawDeliverables) {
      if (!item.isPublished || !item.publishedAt) continue;
      const day = utcDayKey(item.publishedAt);
      const marker: PublishMarker = {
        deliverableId: item.id,
        label: item.label,
        color: colorByDeliverableId.get(item.id) ?? null,
      };
      const existing = markersByDay.get(day);
      if (existing) {
        existing.push(marker);
      } else {
        markersByDay.set(day, [marker]);
      }
    }

    const baseDays = fillFilteredDailyClicksForPeriod([], startDate, endDate);
    for (const entry of baseDays) {
      const dayMs = utcMidnight(new Date(`${entry.day}T00:00:00.000Z`));
      const isFuture = dayMs > todayMs;
      const isToday = dayMs === todayMs;
      const clicksByDeliverable: Record<string, number> = {};
      for (const series of trackedDeliverables) {
        clicksByDeliverable[series.id] = isFuture
          ? 0
          : (filledByDeliverableId.get(series.id)?.get(entry.day) ?? 0);
      }
      chartDays.push({
        day: entry.day,
        isToday,
        isFuture,
        clicksByDeliverable,
        publishedMarkers: markersByDay.get(entry.day) ?? [],
      });
    }
  }

  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    startDateIso: campaign.startDate?.toISOString() ?? null,
    endDateIso: campaign.endDate?.toISOString() ?? null,
    todayDay,
    dayProgress: campaignDayProgress(
      campaign.startDate,
      campaign.endDate,
      today,
    ),
    invoiceNotice: deriveCampaignInvoiceNotice(
      liveInvoice,
      campaign.currency,
      today,
    ),
    campaignTotal: {
      amountDueCents: liveInvoice?.stripeInvoiceAmountDue ?? null,
      currency: (
        liveInvoice?.stripeInvoiceCurrency ??
        liveInvoice?.currency ??
        campaign.currency
      ).toUpperCase(),
    },
    postsPublished: countPublishedPosts(rawDeliverables),
    trackedDeliverables,
    untrackedDeliverables,
    chartDays,
    posts,
  };
}

export function toggleHiddenDeliverable(
  hiddenIds: ReadonlySet<string>,
  deliverableId: string,
  allTrackedIds: readonly string[],
): Set<string> {
  const next = new Set(hiddenIds);
  if (next.has(deliverableId)) {
    next.delete(deliverableId);
    return next;
  }

  next.add(deliverableId);
  const allHidden =
    allTrackedIds.length > 0 && allTrackedIds.every((id) => next.has(id));
  return allHidden ? new Set() : next;
}

export function revealDeliverable(
  hiddenIds: ReadonlySet<string>,
  deliverableId: string,
): Set<string> {
  if (!hiddenIds.has(deliverableId)) return new Set(hiddenIds);
  const next = new Set(hiddenIds);
  next.delete(deliverableId);
  return next;
}

export const UNFOCUSED_SEGMENT_OPACITY = 0.2;

export function segmentFillOpacity(segment: {
  deliverableId: string;
  day: Pick<BrandChartDay, "isToday">;
  selectedDeliverableId: string | null;
}): number {
  const unfocused =
    segment.selectedDeliverableId !== null &&
    segment.selectedDeliverableId !== segment.deliverableId;
  return unfocused ? UNFOCUSED_SEGMENT_OPACITY : 1;
}

export type VisibleClicksSummary = {
  visibleTotalClicks: number;
  visibleCount: number;
  totalTrackedCount: number;
  scaleMax: number;
  isFiltered: boolean;
  clicksLabel: string;
};

export function computeVisibleClicksSummary(
  trackedDeliverables: readonly TrackedDeliverableSeries[],
  chartDays: readonly BrandChartDay[],
  hiddenIds: ReadonlySet<string>,
): VisibleClicksSummary {
  const visible = trackedDeliverables.filter((d) => !hiddenIds.has(d.id));
  const visibleTotalClicks = visible.reduce((sum, d) => sum + d.totalClicks, 0);

  let peak = 0;
  for (const day of chartDays) {
    if (day.isFuture) continue;
    let dayTotal = 0;
    for (const d of visible) {
      dayTotal += day.clicksByDeliverable[d.id] ?? 0;
    }
    if (dayTotal > peak) peak = dayTotal;
  }

  const totalTrackedCount = trackedDeliverables.length;
  const visibleCount = visible.length;
  const isFiltered = totalTrackedCount > 0 && visibleCount < totalTrackedCount;

  return {
    visibleTotalClicks,
    visibleCount,
    totalTrackedCount,
    scaleMax: dailyClicksScaleMax(peak),
    isFiltered,
    clicksLabel: isFiltered
      ? `Clicks, ${visibleCount} of ${totalTrackedCount} posts`
      : "Clicks",
  };
}

export type BrandCampaignListRow = {
  id: string;
  name: string;
  status: string;
  startDateIso: string | null;
  endDateIso: string | null;
  dayProgress: CampaignDayProgress | null;
  creators: string[];
  postsPublished: PostsPublishedCount;
};

export function buildBrandCampaignListRows(
  campaigns: readonly BrandCampaignListItem[],
  today: Date = new Date(),
): BrandCampaignListRow[] {
  return [...campaigns]
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === "active" ? -1 : 1;
      }
      return 0;
    })
    .map((campaign) => {
      const seenCreators = new Set<string>();
      const creators: string[] = [];
      for (const item of campaign.lineItems) {
        const name = item.creator.organization.name;
        if (!seenCreators.has(name)) {
          seenCreators.add(name);
          creators.push(name);
        }
      }
      return {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        startDateIso: campaign.startDate?.toISOString() ?? null,
        endDateIso: campaign.endDate?.toISOString() ?? null,
        dayProgress: campaignDayProgress(
          campaign.startDate,
          campaign.endDate,
          today,
        ),
        creators,
        postsPublished: countPublishedPosts(
          campaign.lineItems.map((item) => ({
            publishedUrl: item.deliverable?.publishedUrl,
          })),
        ),
      };
    });
}
