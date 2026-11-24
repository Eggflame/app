import { describe, expect, it } from "vitest";
import { campaignDayProgress, formatCampaignPeriod } from "./campaign-period";

const NOW = new Date("2026-11-11T12:00:00.000Z");

describe("campaignDayProgress", () => {
  const start = new Date("2026-10-20T00:00:00.000Z");
  const end = new Date("2026-11-30T00:00:00.000Z");

  it("returns inclusive Day N of M inside the planned period", () => {
    expect(campaignDayProgress(start, end, NOW)).toEqual({
      currentDay: 23,
      totalDays: 42,
    });
  });

  it("returns Day 1 on the start date and Day M on the end date", () => {
    expect(campaignDayProgress(start, end, start)).toEqual({
      currentDay: 1,
      totalDays: 42,
    });
    expect(
      campaignDayProgress(start, end, new Date("2026-11-30T23:59:59.000Z")),
    ).toEqual({ currentDay: 42, totalDays: 42 });
  });

  it("returns null outside the period, without dates, or with the end before the start", () => {
    expect(
      campaignDayProgress(start, end, new Date("2026-10-19T12:00:00.000Z")),
    ).toBeNull();
    expect(
      campaignDayProgress(start, end, new Date("2026-12-01T00:00:00.000Z")),
    ).toBeNull();
    expect(campaignDayProgress(null, end, NOW)).toBeNull();
    expect(campaignDayProgress(start, null, NOW)).toBeNull();
    expect(campaignDayProgress(end, start, NOW)).toBeNull();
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

  it("shows a one-day campaign as a single date", () => {
    const day = new Date("2026-11-01T00:00:00.000Z");
    expect(formatCampaignPeriod(day, day, "en-GB")).toBe("1 Nov 2026");
  });

  it("returns null without dates or with the end before the start", () => {
    const day = new Date("2026-11-01T00:00:00.000Z");
    expect(formatCampaignPeriod(null, day, "en-GB")).toBeNull();
    expect(
      formatCampaignPeriod(day, new Date("2026-10-31T00:00:00.000Z"), "en-GB"),
    ).toBeNull();
  });
});
