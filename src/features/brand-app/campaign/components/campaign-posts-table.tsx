"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ChevronsUpDown,
  ExternalLink,
  FileText,
  Inbox,
} from "lucide-react";
import { Fragment, useMemo } from "react";
import { RichTextContent } from "@/components/rich-text/rich-text-content";
import { DateCell } from "@/components/shared/date-cell";
import { EmptyState } from "@/components/shared/empty-state";
import { Placeholder } from "@/components/shared/placeholder";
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
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { BrandSectionHeading } from "../../components/brand-headings";
import { utcShortDayOptions } from "../../home";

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
  const Icon = sort.direction === "asc" ? ArrowUp : ArrowDown;

  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      className={cn(
        "inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-sm",
        align === "right" && "ml-auto justify-end",
        active && "text-foreground",
      )}
    >
      <span>{label}</span>
      {active ? (
        <Icon className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <ChevronsUpDown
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
  const isMobile = useIsMobile();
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
            icon={Inbox}
            message="No posts recorded"
            description="No posts were linked to this campaign."
          />
        ) : (
          <EmptyState
            variant="panel"
            icon={Inbox}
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
        <Table className="max-md:table-fixed md:min-w-[680px]">
          <TableHeader className="bg-transparent">
            <TableRow className="hover:bg-transparent">
              <TableHead
                aria-sort={ariaSort("creator")}
                className="normal-case tracking-normal text-xs font-medium pl-1 max-md:pr-1.5"
              >
                <SortHeaderButton
                  label="Creator"
                  column="creator"
                  sort={sort}
                  onSort={onSort}
                />
              </TableHead>
              <TableHead className="hidden normal-case tracking-normal text-xs font-medium md:table-cell">
                Channel
              </TableHead>
              <TableHead className="hidden normal-case tracking-normal text-xs font-medium md:table-cell">
                Status
              </TableHead>
              <TableHead className="hidden normal-case tracking-normal text-xs font-medium md:table-cell">
                Deadline
              </TableHead>
              <TableHead
                aria-sort={ariaSort("publishedAt")}
                className="hidden normal-case tracking-normal text-xs font-medium md:table-cell"
              >
                <SortHeaderButton
                  label="Published"
                  column="publishedAt"
                  sort={sort}
                  onSort={onSort}
                />
              </TableHead>
              <TableHead className="max-md:w-[92px] max-md:px-1.5 normal-case tracking-normal text-xs font-medium">
                Post
              </TableHead>
              <TableHead
                aria-sort={ariaSort("clicks")}
                className="max-md:w-[84px] max-md:pl-1.5 normal-case tracking-normal text-xs font-medium text-right pr-1"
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
                  ? Math.max(8, Math.round((post.clicks / maxClicks) * 100))
                  : 0;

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
                    <TableCell className="pl-1 font-medium text-foreground max-md:pr-1.5 max-md:py-2.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <ChevronRight
                          className={cn(
                            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
                            isOpen && "rotate-90 text-foreground",
                          )}
                          aria-hidden
                        />
                        <span className="truncate">{post.creatorName}</span>
                      </span>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-5.5 font-normal md:hidden">
                        {post.channelLabel && (
                          <span className="text-xs text-muted-foreground">
                            {post.channelLabel}
                          </span>
                        )}
                        <StatusBadge status={post.status} />
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {post.channelLabel ?? <Placeholder tone="muted" />}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <StatusBadge status={post.status} />
                    </TableCell>
                    <TableCell className="hidden font-mono tabular-nums md:table-cell">
                      <DateCell
                        date={post.deadlineIso}
                        locale={locale}
                        options={
                          post.deadlineIso
                            ? utcShortDayOptions(post.deadlineIso)
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell className="hidden font-mono tabular-nums md:table-cell">
                      <DateCell
                        date={post.publishedAtIso}
                        locale={locale}
                        options={
                          post.publishedAtIso
                            ? utcShortDayOptions(post.publishedAtIso)
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell className="max-md:px-1.5">
                      {post.publishedUrl ? (
                        <a
                          href={post.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap text-xs text-foreground/90 underline-offset-4 hover:text-foreground hover:underline md:min-h-0 md:gap-1.5 md:text-sm"
                        >
                          <span>View post</span>
                          <ExternalLink
                            className="size-3.5 text-muted-foreground"
                            aria-hidden
                          />
                        </a>
                      ) : (
                        <Placeholder tone="faint" />
                      )}
                    </TableCell>
                    <TableCell className="max-md:pl-1.5 pr-1 text-right">
                      {post.clicks === null && post.status !== "published" ? (
                        <Placeholder tone="faint" />
                      ) : post.clicks === null ? (
                        <span className="text-xs text-muted-foreground md:text-sm">
                          Not tracked
                        </span>
                      ) : (
                        <div className="flex items-center justify-end gap-3">
                          <div className="hidden sm:flex w-28 justify-end">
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
                          <span className="text-right font-mono tabular-nums text-foreground md:min-w-12">
                            {post.clicks.toLocaleString("en-US")}
                          </span>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="bg-muted/20 hover:bg-muted/20">
                      <TableCell
                        colSpan={isMobile ? 3 : 7}
                        className="whitespace-normal px-3 py-4 md:px-6 md:py-5"
                      >
                        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1fr)_minmax(220px,300px)]">
                          <div className="space-y-2 min-w-0">
                            <p className="text-xs font-medium text-muted-foreground">
                              Brief
                            </p>
                            {post.brief.trim().length > 0 ? (
                              <RichTextContent
                                markdown={post.brief}
                                className="text-sm max-md:break-words leading-relaxed text-foreground"
                              />
                            ) : (
                              <EmptyState
                                variant="panel"
                                icon={FileText}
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
                                className="flex min-h-9 max-w-full items-center gap-1.5 font-mono text-xs text-foreground underline-offset-4 hover:underline md:min-h-0"
                              >
                                <span className="truncate">
                                  {post.trackedLinkDestination}
                                </span>
                                <ExternalLink
                                  className="size-3 shrink-0 text-muted-foreground"
                                  aria-hidden
                                />
                              </a>
                            ) : post.status === "published" ? (
                              <p className="text-sm text-muted-foreground">
                                Not tracked
                              </p>
                            ) : (
                              <Placeholder tone="faint" />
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
