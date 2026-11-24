"use client";

import { ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { Placeholder } from "@/components/shared/placeholder";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { CampaignClicksChart } from "@/features/brand-app/campaign/components/campaign-clicks-chart";
import { CampaignPostsTable } from "@/features/brand-app/campaign/components/campaign-posts-table";
import {
  type BrandCampaignViewModel,
  type BrandPostSort,
  type BrandPostSortColumn,
  computeVisibleClicksSummary,
  DEFAULT_POST_SORT,
  nextPostSort,
  revealDeliverable,
  toggleHiddenDeliverable,
} from "@/features/brand-app/campaign/view-model";
import { formatCampaignPeriod } from "@/features/brand-app/campaign-period";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function CampaignDetail({
  campaign,
  locale,
}: {
  campaign: BrandCampaignViewModel;
  locale: string;
}) {
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const [openPostId, setOpenPostId] = useState<string | null>(null);
  const [sort, setSort] = useState<BrandPostSort>(DEFAULT_POST_SORT);

  const allTrackedIds = useMemo(
    () => campaign.trackedDeliverables.map((d) => d.id),
    [campaign.trackedDeliverables],
  );

  const clicksSummary = useMemo(
    () =>
      computeVisibleClicksSummary(
        campaign.trackedDeliverables,
        campaign.chartDays,
        hiddenIds,
      ),
    [campaign.trackedDeliverables, campaign.chartDays, hiddenIds],
  );

  const periodLabel = useMemo(
    () =>
      formatCampaignPeriod(campaign.startDateIso, campaign.endDateIso, locale),
    [campaign.startDateIso, campaign.endDateIso, locale],
  );

  const handleToggleSeries = (deliverableId: string) => {
    setHiddenIds((prev) => {
      const next = toggleHiddenDeliverable(prev, deliverableId, allTrackedIds);
      if (next.has(deliverableId) && openPostId === deliverableId) {
        setOpenPostId(null);
      }
      return next;
    });
  };

  const handleShowAll = () => {
    setHiddenIds(new Set());
  };

  const handleTogglePostRow = (postId: string) => {
    if (openPostId === postId) {
      setOpenPostId(null);
      return;
    }
    setOpenPostId(postId);
    setHiddenIds((prev) => revealDeliverable(prev, postId));
  };

  const handleSort = (column: BrandPostSortColumn) => {
    setSort((prev) => nextPostSort(prev, column));
  };

  const notice = campaign.invoiceNotice;
  const noticeDueLabel = notice?.dueDateIso
    ? formatDate(notice.dueDateIso, {
        locale,
        year: undefined,
        timeZone: "UTC",
      })
    : null;
  const noticeAmountLabel =
    notice && notice.amountDueCents !== null
      ? formatCurrency(notice.amountDueCents, notice.currency, locale)
      : null;

  const hasTrackedDeliverables = campaign.trackedDeliverables.length > 0;
  const showChart = hasTrackedDeliverables && campaign.chartDays.length > 0;

  return (
    <div className="flex flex-col gap-7">
      <BreadcrumbOverride segment={campaign.id} label={campaign.name} />

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status={notice.status} />
            <p className="text-foreground">
              {notice.status === "overdue" && noticeDueLabel
                ? `The invoice for this campaign was due on ${noticeDueLabel}.`
                : noticeDueLabel
                  ? `The invoice for this campaign is due on ${noticeDueLabel}.`
                  : "The invoice for this campaign is unpaid."}
              {noticeAmountLabel && (
                <span className="ml-1.5 font-mono font-medium tabular-nums">
                  {noticeAmountLabel}
                </span>
              )}
            </p>
          </div>
          {notice.hostedUrl && (
            <Button asChild size="sm">
              <a
                href={notice.hostedUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Pay invoice</span>
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </Button>
          )}
        </div>
      )}

      <header className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight">
            {campaign.name}
          </h1>
          <StatusBadge status={campaign.status} />
        </div>
        {periodLabel && (
          <p className="text-sm text-muted-foreground tabular-nums">
            {periodLabel}
            {campaign.dayProgress && (
              <>
                {" "}
                · Day {campaign.dayProgress.currentDay} of{" "}
                {campaign.dayProgress.totalDays}
              </>
            )}
          </p>
        )}
      </header>

      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <p className="text-xs text-muted-foreground">
            {clicksSummary.clicksLabel}
          </p>
          {hasTrackedDeliverables ? (
            <p className="mt-1 font-mono text-3xl sm:text-4xl font-semibold leading-none tracking-tight tabular-nums">
              {clicksSummary.visibleTotalClicks.toLocaleString("en-US")}
            </p>
          ) : campaign.posts.length > 0 ? (
            <p className="mt-1 text-2xl sm:text-3xl font-semibold leading-none text-muted-foreground">
              Not tracked
            </p>
          ) : (
            <p className="mt-1 font-mono text-3xl sm:text-4xl font-semibold leading-none text-muted-foreground">
              <Placeholder tone="muted" />
            </p>
          )}
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Posts published</p>
          <p className="mt-1 font-mono text-xl font-semibold leading-none tabular-nums">
            {campaign.postsPublished.published} of{" "}
            {campaign.postsPublished.total}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Campaign total</p>
          <p className="mt-1 font-mono text-xl font-semibold leading-none tabular-nums">
            {campaign.campaignTotal.amountDueCents !== null ? (
              formatCurrency(
                campaign.campaignTotal.amountDueCents,
                campaign.campaignTotal.currency,
                locale,
              )
            ) : (
              <Placeholder tone="muted" />
            )}
          </p>
        </div>
      </div>

      {campaign.posts.length > 0 && !hasTrackedDeliverables && (
        <p className="rounded-xl border border-border bg-card/40 px-4 py-3 text-sm text-muted-foreground">
          No tracked links on this campaign yet. Clicks will appear here once a
          link is added.
        </p>
      )}

      {hasTrackedDeliverables && (
        <section className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {campaign.trackedDeliverables.map((series) => {
                const isHidden = hiddenIds.has(series.id);
                const isDimmed =
                  !isHidden && openPostId !== null && openPostId !== series.id;

                return (
                  <button
                    key={series.id}
                    type="button"
                    aria-pressed={!isHidden}
                    onClick={() => handleToggleSeries(series.id)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-md border border-border bg-card/70 px-2.5 py-1.5 text-xs transition-opacity hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      isHidden &&
                        "opacity-40 line-through decoration-muted-foreground/60",
                      isDimmed && "opacity-55",
                    )}
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: series.color }}
                      aria-hidden
                    />
                    <span className="text-foreground">{series.label}</span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {series.totalClicks.toLocaleString("en-US")}
                    </span>
                  </button>
                );
              })}
              {clicksSummary.isFiltered && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={handleShowAll}
                  className="text-muted-foreground hover:text-foreground"
                >
                  Show all
                </Button>
              )}
            </div>
            {campaign.untrackedDeliverables.length > 0 && (
              <p className="text-right text-xs text-muted-foreground">
                Not tracked:{" "}
                {campaign.untrackedDeliverables
                  .map((item) => item.label)
                  .join(" · ")}
              </p>
            )}
          </div>

          {showChart && (
            <CampaignClicksChart
              days={campaign.chartDays}
              trackedDeliverables={campaign.trackedDeliverables}
              hiddenIds={hiddenIds}
              selectedDeliverableId={openPostId}
              scaleMax={clicksSummary.scaleMax}
              locale={locale}
            />
          )}
        </section>
      )}

      <CampaignPostsTable
        posts={campaign.posts}
        sort={sort}
        openPostId={openPostId}
        locale={locale}
        onSort={handleSort}
        onRowClick={handleTogglePostRow}
      />
    </div>
  );
}
