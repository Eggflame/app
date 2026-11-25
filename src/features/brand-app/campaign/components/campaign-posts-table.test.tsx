import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type BrandPostRow, DEFAULT_POST_SORT } from "../view-model";
import { CampaignPostsTable } from "./campaign-posts-table";

function post(overrides: Partial<BrandPostRow>): BrandPostRow {
  return {
    id: "del_1",
    creatorName: "Marcus Lee",
    channel: "youtube",
    channelLabel: "YouTube",
    label: "Marcus Lee, YouTube",
    status: "in_progress",
    deadlineIso: null,
    publishedAtIso: null,
    publishedUrl: null,
    clicks: null,
    color: null,
    brief: "",
    trackedLinkDestination: null,
    ...overrides,
  };
}

function render(
  posts: BrandPostRow[],
  campaignStatus = "active",
  openPostId: string | null = null,
) {
  return renderToString(
    <CampaignPostsTable
      posts={posts}
      campaignStatus={campaignStatus}
      sort={DEFAULT_POST_SORT}
      openPostId={openPostId}
      locale="en-US"
      onSort={() => {}}
      onRowClick={() => {}}
    />,
  );
}

describe("CampaignPostsTable", () => {
  it("shows a dash, not 'Not tracked', for a post that is not published", () => {
    expect(render([post({})])).not.toContain("Not tracked");
  });

  it("shows 'Not tracked' for a published post without a tracked link", () => {
    const html = render([
      post({
        status: "published",
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAtIso: "2026-11-05T00:00:00.000Z",
      }),
    ]);
    expect(html).toContain("Not tracked");
  });

  it("uses past tense when a completed campaign has no posts", () => {
    const html = render([], "completed");
    expect(html).toContain("No posts were linked to this campaign.");
    expect(html).not.toContain("No posts yet");
  });

  it("shows a sort hint on the sortable headers that are not active", () => {
    const html = render([post({})]);
    expect(html.match(/lucide-chevrons-up-down/g)).toHaveLength(2);
  });

  it("keeps the creator column in view while the table scrolls sideways", () => {
    const html = render([post({})]);
    expect(html).toMatch(/data-slot="table-container"[^>]*overflow-x-auto/);
    const firstCell = html.match(/<td[^>]*>/)?.[0] ?? "";
    expect(firstCell).toMatch(/\bsticky\b/);
  });

  it("shows the year on a publish date from another year", () => {
    const html = render([
      post({
        status: "published",
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAtIso: "2024-11-05T00:00:00.000Z",
      }),
    ]);
    expect(html).toContain("Nov 5, 2024");
  });

  it("shows a dash, not 'Not tracked', as the link of an open unpublished post", () => {
    expect(render([post({})], "active", "del_1")).not.toContain("Not tracked");
  });

  it("renders the deadline date and overdue status badge", () => {
    const html = render([
      post({
        status: "overdue",
        deadlineIso: "2026-11-10T00:00:00.000Z",
      }),
    ]);
    expect(html).toContain("Nov 10");
    expect(html).toContain("overdue");
  });
});
