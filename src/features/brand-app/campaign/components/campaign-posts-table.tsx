"use client";

import { Fragment, useMemo } from "react";
import {
  ChevronRightIcon,
  ChevronUpDownIcon,
  EmptyIcon,
  ExternalLinkIcon,
  PostIcon,
  SortAscendingIcon,
  SortDescendingIcon,
} from "@/components/icons";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { formatDateCellText } from "@/components/shared/date-cell";
import { EmptyState } from "@/components/shared/empty-state";
import { IdentityCell } from "@/components/shared/identity-cell";
import { Placeholder } from "@/components/shared/placeholder";
import { PlatformLabel } from "@/components/shared/platform-icon";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type BrandPostRow,
  type BrandPostSort,
  type BrandPostSortColumn,
  sortBrandPosts,
} from "@/features/brand-app/campaign/view-model";
import { useIsBelow } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { BrandSectionHeading } from "../../components/brand-headings";
import { utcShortDayOptions } from "../../home";

const TABLE_BREAKPOINT = 1024;

function shortDay(iso: string, locale: string): string {
  return formatDateCellText(iso, locale, utcShortDayOptions(iso));
}

/** A post has a deadline until it has a publish date, so one label shows the one that applies. */
export function postDateLabel(
  post: Pick<BrandPostRow, "deadlineIso" | "publishedAtIso">,
  locale: string,
): string | null {
  if (post.publishedAtIso) {
    return `Published ${shortDay(post.publishedAtIso, locale)}`;
  }
  if (post.deadlineIso) return `Due ${shortDay(post.deadlineIso, locale)}`;
  return null;
}

const INTERACTIVE_SELECTORS =
  "a, button, input, select, textarea, [role='checkbox'], [role='menuitem']";

function SortHeaderButton({
  label,
  column,
  sort,
  align = "left",
  onSort,
}: {
  label: string;
  column: BrandPostSortColumn;
  sort: BrandPostSort;
  align?: "left" | "right";
  onSort: (column: BrandPostSortColumn) => void;
}) {
  const active = sort.column === column;
  const Icon =
    sort.direction === "asc" ? SortAscendingIcon : SortDescendingIcon;

  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      className={cn(
        "inline-flex items-center gap-1 uppercase text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-sm",
        align === "right" && "ml-auto justify-end",
        active && "text-foreground",
      )}
    >
      <span>{label}</span>
      {active ? (
        <Icon className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <ChevronUpDownIcon
          className="size-3.5 shrink-0 text-muted-foreground/50"
          aria-hidden
        />
      )}
    </button>
  );
}

export function CampaignPostsTable({
  posts,
  campaignStatus,
  sort,
  openPostId,
  locale,
  onSort,
  onRowClick,
}: {
  posts: readonly BrandPostRow[];
  campaignStatus: string;
  sort: BrandPostSort;
  openPostId: string | null;
  locale: string;
  onSort: (column: BrandPostSortColumn) => void;
  onRowClick: (postId: string) => void;
}) {
  const isNarrow = useIsBelow(TABLE_BREAKPOINT);
  const sortedPosts = useMemo(() => sortBrandPosts(posts, sort), [posts, sort]);

  const maxClicks = useMemo(
    () => Math.max(0, ...posts.map((post) => post.clicks ?? 0)),
    [posts],
  );

  const ariaSort = (column: BrandPostSortColumn) => {
    if (sort.column !== column) return "none" as const;
    return sort.direction === "asc"
      ? ("ascending" as const)
      : ("descending" as const);
  };

  if (posts.length === 0) {
    return (
      <section className="space-y-3">
        <BrandSectionHeading>Posts</BrandSectionHeading>
        {campaignStatus === "completed" ? (
          <EmptyState
            variant="panel"
            icon={EmptyIcon}
            message="No posts recorded"
            description="No posts were linked to this campaign."
          />
        ) : (
          <EmptyState
            variant="panel"
            icon={EmptyIcon}
            message="No posts yet"
            description="Posts for this campaign will appear here."
          />
        )}
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <BrandSectionHeading count={posts.length}>Posts</BrandSectionHeading>
      <div className="w-full">
        <Table className="table-fixed lg:min-w-[680px]">
          <TableHeader className="bg-transparent">
            <TableRow className="hover:bg-transparent">
              <TableHead
                aria-sort={ariaSort("creator")}
                className="pl-1 max-lg:pr-1.5"
              >
                <SortHeaderButton
                  label="Creator"
                  column="creator"
                  sort={sort}
                  onSort={onSort}
                />
              </TableHead>
              <TableHead className="hidden w-[128px] lg:table-cell">
                Status
              </TableHead>
              <TableHead
                aria-sort={ariaSort("publishedAt")}
                className="hidden w-[148px] lg:table-cell"
              >
                <SortHeaderButton
                  label="Date"
                  column="publishedAt"
                  sort={sort}
                  onSort={onSort}
                />
              </TableHead>
              <TableHead className="w-[92px] max-lg:px-1.5 lg:w-[104px]">
                Post
              </TableHead>
              <TableHead
                aria-sort={ariaSort("clicks")}
                className="w-[84px] pr-1 text-right max-lg:pl-1.5 lg:w-[164px]"
              >
                <div className="flex justify-end">
                  <SortHeaderButton
                    label="Clicks"
                    column="clicks"
                    sort={sort}
                    align="right"
                    onSort={onSort}
                  />
                </div>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedPosts.map((post) => {
              const isOpen = openPostId === post.id;
              const isDimmed = openPostId !== null && !isOpen;
              const barPercent =
                post.clicks !== null && post.clicks > 0 && maxClicks > 0
                  ? // biome-ignore lint/plugin: bar width in percent, not money
                    Math.max(8, Math.round((post.clicks / maxClicks) * 100))
                  : 0;
              const dateLabel = postDateLabel(post, locale);

              return (
                <Fragment key={post.id}>
                  <TableRow
                    tabIndex={0}
                    aria-expanded={isOpen}
                    data-state={isOpen ? "selected" : undefined}
                    className="group/post cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                    onClick={(event) => {
                      const target = event.target as HTMLElement;
                      if (target.closest(INTERACTIVE_SELECTORS)) return;
                      onRowClick(post.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      const target = event.target as HTMLElement;
                      if (target.closest(INTERACTIVE_SELECTORS)) return;
                      event.preventDefault();
                      onRowClick(post.id);
                    }}
                  >
                    <TableCell className="pl-1 max-lg:py-2.5 max-lg:pr-1.5">
                      <div className="flex min-w-0 items-start gap-2">
                        <ChevronRightIcon
                          className={cn(
                            "mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
                            isOpen && "rotate-90 text-foreground",
                          )}
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <IdentityCell
                            primary={post.creatorName}
                            secondary={
                              post.channel && (
                                <PlatformLabel platform={post.channel} />
                              )
                            }
                          />
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 lg:hidden">
                            <StatusBadge status={post.status} kind="post" />
                            {dateLabel && (
                              <span className="whitespace-nowrap text-xs text-muted-foreground">
                                {dateLabel}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <StatusBadge status={post.status} kind="post" />
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">
                      {dateLabel ?? <Placeholder tone="muted" />}
                    </TableCell>
                    <TableCell className="max-lg:px-1.5">
                      {post.publishedUrl ? (
                        <a
                          href={post.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap text-xs text-foreground/90 hover:text-foreground text-link lg:min-h-0 lg:gap-1.5 lg:text-sm"
                        >
                          <span>View post</span>
                          <ExternalLinkIcon
                            className="size-3.5 text-muted-foreground"
                            aria-hidden
                          />
                        </a>
                      ) : (
                        <Placeholder tone="muted" />
                      )}
                    </TableCell>
                    <TableCell className="pr-1 text-right max-lg:pl-1.5">
                      {post.clicks === null && post.status !== "published" ? (
                        <Placeholder tone="muted" />
                      ) : post.clicks === null ? (
                        <span className="text-xs text-muted-foreground lg:text-sm">
                          Not tracked
                        </span>
                      ) : (
                        <div className="flex items-center justify-end gap-3">
                          <div className="hidden w-20 justify-end lg:flex">
                            {barPercent > 0 && (
                              <span
                                className="block h-1.5 rounded-full transition-opacity duration-150"
                                style={{
                                  width: `${barPercent}%`,
                                  backgroundColor: post.color ?? undefined,
                                  opacity: isDimmed ? 0.3 : 1,
                                }}
                                aria-hidden
                              />
                            )}
                          </div>
                          <span className="text-right font-mono tabular-nums text-foreground lg:min-w-12">
                            {post.clicks.toLocaleString("en-US")}
                          </span>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="bg-muted/20 hover:bg-muted/20">
                      <TableCell
                        colSpan={isNarrow ? 3 : 5}
                        className="whitespace-normal px-3 py-4 lg:px-6 lg:py-5"
                      >
                        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(220px,300px)]">
                          <div className="space-y-2 min-w-0">
                            <p className="text-xs font-medium text-muted-foreground">
                              Brief
                            </p>
                            {post.brief.trim().length > 0 ? (
                              <RichTextContent
                                markdown={post.brief}
                                className="text-sm max-lg:break-words leading-relaxed text-foreground"
                              />
                            ) : (
                              <EmptyState
                                variant="panel"
                                icon={PostIcon}
                                message="No brief yet"
                                description="No brief has been added for this post."
                                className="p-4"
                              />
                            )}
                          </div>
                          <div className="space-y-2 min-w-0">
                            <p className="text-xs font-medium text-muted-foreground">
                              Tracked link destination
                            </p>
                            {post.trackedLinkDestination ? (
                              <a
                                href={post.trackedLinkDestination}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={post.trackedLinkDestination}
                                className="flex min-h-9 max-w-full items-center gap-1.5 font-mono text-xs text-foreground text-link lg:min-h-0"
                              >
                                <span className="truncate">
                                  {post.trackedLinkDestination}
                                </span>
                                <ExternalLinkIcon
                                  className="size-3 shrink-0 text-muted-foreground"
                                  aria-hidden
                                />
                              </a>
                            ) : post.status === "published" ? (
                              <p className="text-sm text-muted-foreground">
                                Not tracked
                              </p>
                            ) : (
                              <Placeholder tone="muted" />
                            )}
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
