import { ChevronRight, ExternalLink, FileText, Megaphone } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { Placeholder } from "@/components/shared/placeholder";
import { PLATFORM_LABELS } from "@/components/shared/platform-icon";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { formatCampaignPeriod } from "@/features/brand-app/campaign-period";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  formatUtcShortDay,
  type HomeCampaignRow,
  type LatestPostRow,
} from "../home";
import type { BrandInvoiceRow } from "../invoices";
import { BrandPageTitle, BrandSectionHeading } from "./brand-headings";
import { HomeCampaignSparkline } from "./home-campaign-sparkline";

interface BrandHomeViewProps {
  greeting: string;
  summaryLine: string;
  unpaidInvoices: BrandInvoiceRow[];
  activeCampaigns: HomeCampaignRow[];
  latestPosts: LatestPostRow[];
  locale: string;
}

export function BrandHomeView({
  greeting,
  summaryLine,
  unpaidInvoices,
  activeCampaigns,
  latestPosts,
  locale,
}: BrandHomeViewProps) {
  return (
    <div className="flex flex-col gap-10">
      <header className="space-y-1.5">
        <BrandPageTitle>{greeting}</BrandPageTitle>
        <p className="text-sm text-muted-foreground">{summaryLine}</p>
      </header>

      {unpaidInvoices.length > 0 && (
        <section className="space-y-3">
          <BrandSectionHeading count={unpaidInvoices.length}>
            To pay
          </BrandSectionHeading>
          <div className="flex flex-col gap-3">
            {unpaidInvoices.map((invoice) => {
              const dueText = invoice.dueDate
                ? invoice.isOverdue
                  ? `It was due on ${formatUtcShortDay(invoice.dueDate, locale)}.`
                  : `Due on ${formatUtcShortDay(invoice.dueDate, locale)}.`
                : null;
              const invoiceLabel = invoice.number
                ? `Invoice ${invoice.number}.`
                : null;
              const subline = [invoiceLabel, dueText].filter(Boolean).join(" ");

              return (
                <div
                  key={invoice.id}
                  className="flex flex-col gap-4 rounded-xl border border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link
                        href={`/brand/campaigns/${invoice.campaignId}`}
                        className="font-medium text-foreground hover:underline underline-offset-4 truncate"
                      >
                        {invoice.campaignName}
                      </Link>
                      <StatusBadge status={invoice.status} />
                    </div>
                    {subline && (
                      <p className="text-xs text-muted-foreground">{subline}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end shrink-0">
                    <span className="font-mono text-base font-semibold tabular-nums text-foreground">
                      {formatCurrency(
                        invoice.amountDueCents,
                        invoice.currency,
                        locale,
                      )}
                    </span>
                    {invoice.hostedUrl && (
                      <Button asChild size="sm">
                        <a
                          href={invoice.hostedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Pay invoice
                          <ExternalLink className="size-3.5" aria-hidden />
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <BrandSectionHeading count={activeCampaigns.length}>
            Active campaigns
          </BrandSectionHeading>
          <Link
            href="/brand/campaigns"
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            All campaigns
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {activeCampaigns.length === 0 ? (
          <EmptyState
            variant="panel"
            icon={Megaphone}
            message="No active campaigns"
            description="When a campaign goes live, you will see its progress and daily clicks here."
          />
        ) : (
          <div className="divide-y divide-border border-y border-border">
            {activeCampaigns.map((campaign) => {
              const period = formatCampaignPeriod(
                campaign.startDate,
                campaign.endDate,
                locale,
              );
              const dayText = campaign.dayProgress
                ? `Day ${campaign.dayProgress.currentDay} of ${campaign.dayProgress.totalDays}`
                : null;
              const dateMeta = [period, dayText].filter(Boolean).join(" · ");

              return (
                <Link
                  key={campaign.id}
                  href={`/brand/campaigns/${campaign.id}`}
                  className="group grid grid-cols-1 gap-4 py-5 transition-colors hover:bg-muted/30 -mx-3 px-3 rounded-lg xl:grid-cols-[minmax(220px,1.5fr)_minmax(140px,0.95fr)_minmax(170px,1.15fr)_auto] xl:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-base font-semibold text-foreground truncate">
                      {campaign.name}
                    </p>
                    {dateMeta && (
                      <p className="text-xs text-muted-foreground">
                        {dateMeta}
                      </p>
                    )}
                    {campaign.creators.length > 0 && (
                      <p className="text-xs text-muted-foreground/80 truncate">
                        {campaign.creators.join(", ")}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-foreground/90">
                      {campaign.publishedCount} of {campaign.totalPostsCount}{" "}
                      {campaign.totalPostsCount === 1 ? "post" : "posts"}{" "}
                      published
                    </p>
                    {campaign.totalPostsCount > 0 && (
                      <div className="flex gap-1" aria-hidden>
                        {Array.from(
                          { length: campaign.totalPostsCount },
                          (_, i) => i + 1,
                        ).map((slot) => (
                          <span
                            key={`${campaign.id}-post-${slot}`}
                            className={cn(
                              "h-1 flex-1 rounded-full",
                              slot <= campaign.publishedCount
                                ? "bg-foreground/85"
                                : "bg-muted-foreground/25",
                            )}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center">
                    <HomeCampaignSparkline
                      days={campaign.sparkline}
                      startDate={campaign.startDate}
                      endDate={campaign.endDate}
                      locale={locale}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 xl:justify-end">
                    {campaign.hasTrackedLinks ? (
                      <div className="text-left xl:text-right">
                        <p className="text-xl/6 font-bold tracking-[-0.02em] tabular-nums text-foreground">
                          {campaign.totalClicks.toLocaleString("en-US")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {campaign.totalClicks === 1 ? "click" : "clicks"}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Not tracked
                      </span>
                    )}
                    <ChevronRight className="size-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground shrink-0" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <BrandSectionHeading>Latest posts</BrandSectionHeading>
        {latestPosts.length === 0 ? (
          <EmptyState
            variant="panel"
            icon={FileText}
            message="No published posts yet"
            description="Published posts across your campaigns will appear here."
          />
        ) : (
          <div className="divide-y divide-border border-y border-border">
            {latestPosts.map((post) => {
              const date = post.publishedAt ? (
                formatUtcShortDay(post.publishedAt, locale)
              ) : (
                <Placeholder tone="muted" />
              );
              const platform = post.platform ? (
                PLATFORM_LABELS[post.platform]
              ) : (
                <Placeholder tone="muted" />
              );
              const campaignLink = (
                <Link
                  href={`/brand/campaigns/${post.campaignId}`}
                  className="truncate text-muted-foreground transition-colors hover:text-foreground"
                >
                  {post.campaignName}
                </Link>
              );
              const viewPost = post.publishedUrl ? (
                <a
                  href={post.publishedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  View post
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              ) : (
                <Placeholder tone="muted" />
              );
              const clicks =
                post.clicks !== null ? (
                  <>
                    <span className="font-medium tabular-nums text-foreground">
                      {post.clicks.toLocaleString("en-US")}
                    </span>{" "}
                    <span className="text-xs text-muted-foreground">
                      {post.clicks === 1 ? "click" : "clicks"}
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Not tracked
                  </span>
                );

              return (
                <div key={post.id} className="py-3.5 text-sm">
                  <div className="flex flex-col gap-1 xl:hidden">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-medium text-foreground">
                        {post.creatorName}
                        <span className="font-normal text-muted-foreground">
                          {" · "}
                          {platform}
                        </span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap">
                        {clicks}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                        <span className="shrink-0 tabular-nums">{date}</span>
                        <span aria-hidden>·</span>
                        {campaignLink}
                      </span>
                      <span className="shrink-0">{viewPost}</span>
                    </div>
                  </div>
                  <div className="hidden grid-cols-[72px_minmax(130px,1.1fr)_96px_minmax(150px,1.3fr)_100px_110px] items-center gap-4 xl:grid">
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {date}
                    </span>
                    <span className="truncate font-medium text-foreground">
                      {post.creatorName}
                    </span>
                    <span className="truncate text-muted-foreground">
                      {platform}
                    </span>
                    {campaignLink}
                    <div>{viewPost}</div>
                    <div className="whitespace-nowrap text-right">{clicks}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
