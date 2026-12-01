import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type BrandPostRow, DEFAULT_POST_SORT } from "../view-model";
import { CampaignPostsTable, postDateLabel } from "./campaign-posts-table";

const narrowState = vi.hoisted(() => ({ value: false }));

vi.mock("@/hooks/use-mobile", () => ({
  useIsBelow: () => narrowState.value,
}));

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
  beforeEach(() => {
    narrowState.value = false;
  });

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

  it("groups channel under the creator and keeps status and date on a narrow screen", () => {
    const html = render([
      post({
        status: "published",
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAtIso: "2026-11-05T00:00:00.000Z",
        deadlineIso: "2026-11-01T00:00:00.000Z",
        clicks: 420,
      }),
    ]);

    expect(html).toContain("lg:min-w-[680px]");
    expect(html).not.toMatch(/\bclass="[^"]*(?<!:)min-w-\[680px\]/);

    const heads = [...html.matchAll(/<th\b[^>]*>.*?<\/th>/g)].map((m) => m[0]);
    expect(heads.map((head) => head.replace(/<[^>]+>/g, ""))).toEqual([
      "Creator",
      "Status",
      "Date",
      "Post",
      "Clicks",
    ]);
    expect(heads[0]).not.toMatch(/(?<![-\w])hidden(?![-\w])/);
    expect(heads[1]).toMatch(/(?<![-\w])hidden(?![-\w])/);
    expect(heads[2]).toMatch(/(?<![-\w])hidden(?![-\w])/);
    expect(heads[3]).not.toMatch(/(?<![-\w])hidden(?![-\w])/);
    expect(heads[4]).not.toMatch(/(?<![-\w])hidden(?![-\w])/);

    const firstCell = html.match(/<td[^>]*>.*?<\/td>/)?.[0] ?? "";
    expect(firstCell).toContain("Marcus Lee");
    expect(firstCell).toContain("YouTube");
    expect(firstCell).toContain("lg:hidden");
    expect(firstCell).toContain("Published");
    expect(firstCell).toContain("Published Nov 5");
    expect(html).toContain("View post");
    expect(html).toContain("420");
  });

  it("shows the deadline until the post has a publish date", () => {
    expect(
      postDateLabel(
        { deadlineIso: "2026-12-10T00:00:00.000Z", publishedAtIso: null },
        "en-US",
      ),
    ).toBe("Due Dec 10");
    expect(
      postDateLabel(
        {
          deadlineIso: "2026-12-10T00:00:00.000Z",
          publishedAtIso: "2026-12-08T00:00:00.000Z",
        },
        "en-US",
      ),
    ).toBe("Published Dec 8");
    expect(
      postDateLabel({ deadlineIso: null, publishedAtIso: null }, "en-US"),
    ).toBeNull();
  });

  it("keeps the expanded brief inside the viewport with the narrow colSpan", () => {
    narrowState.value = true;
    const html = render(
      [
        post({
          brief: "Architecture breakdown",
          trackedLinkDestination:
            "https://vectorbase.dev/launch?ref=jonas-substack-long-url",
        }),
      ],
      "active",
      "del_1",
    );

    expect(html).toContain('colSpan="3"');
    expect(html).toContain("grid-cols-[minmax(0,1fr)]");
    expect(html).toContain("Architecture breakdown");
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
    expect(html).toContain("Overdue");
  });
});
