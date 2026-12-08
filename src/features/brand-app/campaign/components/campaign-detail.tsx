"use client";

import { useMemo, useState } from "react";
import { ExternalLinkIcon, LinkIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { PageTitle } from "@/components/shared/page-title";
import { Placeholder } from "@/components/shared/placeholder";
import { PlatformLabel } from "@/components/shared/platform-icon";
import { RowLink } from "@/components/shared/row-link";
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
import { formatTargetDate } from "@/features/brand-app/campaign-period";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { utcShortDayOptions } from "../../home";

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

  const targetDateLabel = useMemo(
    () => formatTargetDate(campaign.targetDateIso, locale),
    [campaign.targetDateIso, locale],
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
        ...utcShortDayOptions(notice.dueDateIso),
      })
    : null;
  const noticeAmountLabel =
    notice &&
    notice.amountDueCents !== null &&
    notice.amountDueCents !== campaign.campaignTotal.amountDueCents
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
            <StatusBadge status={notice.status} kind="brandInvoice" />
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
            <Button asChild size="sm" className="max-md:h-9">
              <a
                href={notice.hostedUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Pay invoice</span>
                <ExternalLinkIcon className="size-3.5" aria-hidden />
              </a>
            </Button>
          )}
        </div>
      )}

      <header className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>{campaign.name}</PageTitle>
          <StatusBadge status={campaign.status} kind="campaign" />
        </div>
        {targetDateLabel && (
          <p className="text-sm text-muted-foreground tabular-nums">
            Target go-live {targetDateLabel}
          </p>
        )}
      </header>

      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <p className="text-xs text-muted-foreground">
            {clicksSummary.clicksLabel}
          </p>
          {hasTrackedDeliverables ? (
            <p className="stat mt-1">
              {clicksSummary.visibleTotalClicks.toLocaleString("en-US")}
            </p>
          ) : campaign.posts.length > 0 ? (
            <p className="stat mt-1 text-muted-foreground">Not tracked</p>
          ) : (
            <p className="stat mt-1 text-muted-foreground">
              <Placeholder tone="muted" />
            </p>
          )}
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Posts published</p>
          <p className="stat mt-1">
            {campaign.postsPublished.published} of{" "}
            {campaign.postsPublished.total}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">
            {campaign.campaignTotal.amountDueCents !== null
              ? "Campaign total, incl. VAT"
              : "Campaign total"}
          </p>
          {campaign.campaignTotal.amountDueCents !== null ? (
            <p className="stat mt-1">
              {formatCurrency(
                campaign.campaignTotal.amountDueCents,
                campaign.campaignTotal.currency,
                locale,
              )}
            </p>
          ) : (
            <p className="mt-1 text-sm/8 text-muted-foreground">
              Not invoiced yet
            </p>
          )}
        </div>
        {campaign.invoice && (
          <div>
            <p className="text-xs text-muted-foreground">Invoice</p>
            <div className="mt-1 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
              {campaign.invoice.number && (
                <span className="font-mono text-small font-medium tabular-nums">
                  {campaign.invoice.number}
                </span>
              )}
              {!notice && (
                <StatusBadge
                  status={campaign.invoice.status}
                  kind="brandInvoice"
                />
              )}
              {campaign.invoice.hostedUrl && (
                <RowLink
                  href={campaign.invoice.hostedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View invoice
                  <ExternalLinkIcon className="size-3.5" aria-hidden />
                </RowLink>
              )}
            </div>
          </div>
        )}
      </div>

      {campaign.posts.length > 0 && !hasTrackedDeliverables && (
        <EmptyState
          variant="panel"
          icon={LinkIcon}
          message="No tracked links yet"
          description="Clicks will appear here once a link is added."
        />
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
                      "inline-flex max-w-full shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-border bg-card/70 px-2.5 py-1.5 text-xs transition-opacity hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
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
                    <span className="truncate text-foreground">
                      {series.creatorName}
                    </span>
                    {series.channel && (
                      <PlatformLabel
                        platform={series.channel}
                        className="text-muted-foreground"
                      />
                    )}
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
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                >
                  Show all
                </Button>
              )}
            </div>
            {campaign.untrackedDeliverables.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground md:text-right">
                Not tracked:
                {campaign.untrackedDeliverables.map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1.5"
                  >
                    {item.creatorName}
                    {item.channel && <PlatformLabel platform={item.channel} />}
                  </span>
                ))}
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
        campaignStatus={campaign.status}
        sort={sort}
        openPostId={openPostId}
        locale={locale}
        onSort={handleSort}
        onRowClick={handleTogglePostRow}
      />
    </div>
  );
}
