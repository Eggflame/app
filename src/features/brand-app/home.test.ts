import { describe, expect, it } from "vitest";
import {
  brandGreetingFor,
  buildCampaignSparkline,
  campaignDayProgress,
  formatCampaignPeriod,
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

describe("campaignDayProgress", () => {
  const start = new Date("2026-10-20T00:00:00.000Z");
  const end = new Date("2026-11-30T00:00:00.000Z");

  it("returns inclusive Day N of M inside the planned period", () => {
    expect(campaignDayProgress(start, end, NOW)).toEqual({
      currentDay: 23,
      totalDays: 42,
    });
  });

  it("returns Day 1 on startDate and Day M on endDate", () => {
    expect(campaignDayProgress(start, end, start)).toEqual({
      currentDay: 1,
      totalDays: 42,
    });
    expect(campaignDayProgress(start, end, end)).toEqual({
      currentDay: 42,
      totalDays: 42,
    });
  });

  it("returns null before startDate, after endDate, or when dates are missing", () => {
    expect(
      campaignDayProgress(start, end, new Date("2026-10-19T12:00:00.000Z")),
    ).toBeNull();
    expect(
      campaignDayProgress(start, end, new Date("2026-12-01T00:00:00.000Z")),
    ).toBeNull();
    expect(campaignDayProgress(null, end, NOW)).toBeNull();
    expect(campaignDayProgress(start, null, NOW)).toBeNull();
  });
});

describe("formatCampaignPeriod", () => {
  it("omits the start year when start and end are in the same year", () => {
    expect(
      formatCampaignPeriod(
        new Date("2026-10-20T00:00:00.000Z"),
        new Date("2026-11-30T00:00:00.000Z"),
        "en-GB",
      ),
    ).toBe("20 Oct – 30 Nov 2026");
  });

  it("includes both years when the period crosses a year boundary", () => {
    expect(
      formatCampaignPeriod(
        new Date("2026-12-15T00:00:00.000Z"),
        new Date("2027-01-15T00:00:00.000Z"),
        "en-GB",
      ),
    ).toBe("15 Dec 2026 – 15 Jan 2027");
  });
});

describe("buildCampaignSparkline", () => {
  it("builds one point per UTC day, sums links on the same day, and leaves future days empty", () => {
    const start = new Date("2026-11-09T00:00:00.000Z");
    const end = new Date("2026-11-13T00:00:00.000Z");
    const series = buildCampaignSparkline(
      start,
      end,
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
});

describe("toHomeCampaignRows & toLatestPostRows", () => {
  it("deduplicates creators, counts published posts, and sums filtered clicks", () => {
    const rows = toHomeCampaignRows(
      [
        {
          id: "cmp_1",
          name: "Vectorbase 2.0 launch",
          startDate: new Date("2026-11-10T00:00:00.000Z"),
          endDate: new Date("2026-11-12T00:00:00.000Z"),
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
      creators: ["Priya Raman"],
      publishedCount: 1,
      totalPostsCount: 2,
      hasTrackedLinks: true,
      totalClicks: 120,
      dayProgress: { currentDay: 2, totalDays: 3 },
    });
    expect(rows[0].sparkline).toHaveLength(3);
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
