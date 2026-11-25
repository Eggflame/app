import { describe, expect, it } from "vitest";
import {
  brandGreetingFor,
  buildCampaignSparkline,
  formatUtcShortDay,
  homeSummaryLine,
  toHomeCampaignRows,
  toLatestPostRows,
} from "./home";

const NOW = new Date("2026-11-11T14:00:00.000Z");

describe("brandGreetingFor", () => {
  it("greets by time of day using the first name", () => {
    expect(
      brandGreetingFor(
        "Maya Hoffmann",
        new Date("2026-11-11T09:00:00.000Z"),
        "UTC",
      ),
    ).toBe("Good morning, Maya");
    expect(brandGreetingFor("Maya Hoffmann", NOW, "UTC")).toBe(
      "Good afternoon, Maya",
    );
    expect(
      brandGreetingFor(
        "Maya Hoffmann",
        new Date("2026-11-11T20:00:00.000Z"),
        "UTC",
      ),
    ).toBe("Good evening, Maya");
  });

  it("drops the name when missing or an email address", () => {
    expect(brandGreetingFor("", NOW, "UTC")).toBe("Good afternoon");
    expect(brandGreetingFor("maya@vectorbase.dev", NOW, "UTC")).toBe(
      "Good afternoon",
    );
  });
});

describe("homeSummaryLine", () => {
  it("handles plural campaigns and singular invoice", () => {
    expect(homeSummaryLine(2, 1)).toBe(
      "2 campaigns are running. 1 invoice is waiting for payment.",
    );
  });

  it("handles singular campaign and zero invoices", () => {
    expect(homeSummaryLine(1, 0)).toBe("1 campaign is running.");
  });

  it("handles zero active campaigns with plural invoices", () => {
    expect(homeSummaryLine(0, 2)).toBe(
      "No campaigns are running right now. 2 invoices are waiting for payment.",
    );
  });
});

describe("buildCampaignSparkline", () => {
  it("builds one point per UTC day, sums links on the same day, and leaves future days empty", () => {
    const period = {
      start: new Date("2026-11-09T00:00:00.000Z"),
      end: new Date("2026-11-13T00:00:00.000Z"),
    };
    const series = buildCampaignSparkline(
      period,
      [
        { day: new Date("2026-11-09T00:00:00.000Z"), filteredClickCount: 10 },
        { day: new Date("2026-11-09T00:00:00.000Z"), filteredClickCount: 5 },
        { day: new Date("2026-11-11T00:00:00.000Z"), filteredClickCount: 8 },
        { day: new Date("2026-11-12T00:00:00.000Z"), filteredClickCount: 99 },
      ],
      NOW,
    );

    expect(series).toEqual([
      { day: "2026-11-09", clicks: 15, isFuture: false, isToday: false },
      { day: "2026-11-10", clicks: 0, isFuture: false, isToday: false },
      { day: "2026-11-11", clicks: 8, isFuture: false, isToday: true },
      { day: "2026-11-12", clicks: 0, isFuture: true, isToday: false },
      { day: "2026-11-13", clicks: 0, isFuture: true, isToday: false },
    ]);
  });

  it("returns empty when period is null", () => {
    expect(buildCampaignSparkline(null, [], NOW)).toEqual([]);
  });
});

describe("toHomeCampaignRows & toLatestPostRows", () => {
  it("deduplicates creators, counts published posts, sums filtered clicks, and builds sparkline from activatedAt to today", () => {
    const rows = toHomeCampaignRows(
      [
        {
          id: "cmp_1",
          name: "Vectorbase 2.0 launch",
          targetDate: new Date("2026-11-15T00:00:00.000Z"),
          activatedAt: new Date("2026-11-09T10:00:00.000Z"),
          lineItems: [
            {
              creator: { id: "cr_1", organization: { name: "Priya Raman" } },
              deliverable: {
                id: "del_1",
                publishedUrl: "https://youtube.com/watch?v=1",
                trackedLink: { id: "lnk_1", filteredClickCount: 120 },
              },
            },
            {
              creator: { id: "cr_1", organization: { name: "Priya Raman" } },
              deliverable: {
                id: "del_2",
                publishedUrl: null,
                trackedLink: null,
              },
            },
          ],
        },
      ],
      [
        {
          trackedLinkId: "lnk_1",
          day: new Date("2026-11-10T00:00:00.000Z"),
          filteredClickCount: 120,
        },
      ],
      NOW,
    );

    expect(rows[0]).toMatchObject({
      targetDate: new Date("2026-11-15T00:00:00.000Z"),
      chartPeriod: {
        start: new Date("2026-11-09T00:00:00.000Z"),
        end: new Date("2026-11-11T00:00:00.000Z"),
      },
      creators: ["Priya Raman"],
      publishedCount: 1,
      totalPostsCount: 2,
      hasTrackedLinks: true,
      totalClicks: 120,
    });
    expect(rows[0].sparkline).toHaveLength(3);
  });

  it("hides the sparkline when activatedAt is missing", () => {
    const rows = toHomeCampaignRows(
      [
        {
          id: "cmp_1",
          name: "Legacy campaign",
          targetDate: null,
          activatedAt: null,
          lineItems: [
            {
              creator: { id: "cr_1", organization: { name: "Priya Raman" } },
              deliverable: {
                id: "del_1",
                publishedUrl: "https://youtube.com/watch?v=1",
                trackedLink: { id: "lnk_1", filteredClickCount: 50 },
              },
            },
          ],
        },
      ],
      [],
      NOW,
    );

    expect(rows[0].chartPeriod).toBeNull();
    expect(rows[0].sparkline).toEqual([]);
  });

  it("maps untracked latest posts to null clicks (never zero)", () => {
    const posts = toLatestPostRows([
      {
        id: "del_1",
        publishedAt: new Date("2026-11-05T00:00:00.000Z"),
        publishedUrl: "https://linkedin.com/posts/1",
        channel: { platform: "linkedin" },
        trackedLink: null,
        lineItem: {
          creator: { organization: { name: "Elena Costa" } },
          campaign: { id: "cmp_1", name: "Vectorbase 2.0 launch" },
        },
      },
    ]);

    expect(posts[0].clicks).toBeNull();
  });
});

describe("formatUtcShortDay", () => {
  it("leaves out the year for a date in the current year", () => {
    expect(
      formatUtcShortDay(new Date("2026-04-27T00:00:00.000Z"), "en-US", NOW),
    ).toBe("Apr 27");
  });

  it("shows the year for a date in another year", () => {
    expect(
      formatUtcShortDay(new Date("2025-04-27T00:00:00.000Z"), "en-US", NOW),
    ).toBe("Apr 27, 2025");
  });
});
