import { describe, expect, it } from "vitest";
import { campaignChartPeriod, formatTargetDate } from "./campaign-period";

const TODAY = new Date("2026-11-11T14:30:00.000Z");

describe("campaignChartPeriod", () => {
  it("runs from activation UTC day to today for an active campaign", () => {
    expect(
      campaignChartPeriod(
        {
          status: "active",
          activatedAt: new Date("2026-10-20T16:45:00.000Z"),
          completedAt: null,
        },
        TODAY,
      ),
    ).toEqual({
      start: new Date("2026-10-20T00:00:00.000Z"),
      end: new Date("2026-11-11T00:00:00.000Z"),
    });
  });

  it("stops on the completion UTC day for a completed campaign", () => {
    expect(
      campaignChartPeriod(
        {
          status: "completed",
          activatedAt: new Date("2026-09-01T09:15:00.000Z"),
          completedAt: new Date("2026-09-25T21:00:00.000Z"),
        },
        TODAY,
      ),
    ).toEqual({
      start: new Date("2026-09-01T00:00:00.000Z"),
      end: new Date("2026-09-25T00:00:00.000Z"),
    });
  });

  it("handles activation and end on the same UTC day", () => {
    expect(
      campaignChartPeriod(
        {
          status: "active",
          activatedAt: new Date("2026-11-11T08:00:00.000Z"),
        },
        TODAY,
      ),
    ).toEqual({
      start: new Date("2026-11-11T00:00:00.000Z"),
      end: new Date("2026-11-11T00:00:00.000Z"),
    });
  });

  it("returns null when activatedAt is missing", () => {
    expect(
      campaignChartPeriod(
        {
          status: "active",
          activatedAt: null,
          completedAt: null,
        },
        TODAY,
      ),
    ).toBeNull();
  });

  it("returns null when end is before activation day", () => {
    expect(
      campaignChartPeriod(
        {
          status: "active",
          activatedAt: new Date("2026-11-12T00:00:00.000Z"),
        },
        TODAY,
      ),
    ).toBeNull();
  });

  it("extends active campaign end to the latest deliverable deadline when later than today", () => {
    expect(
      campaignChartPeriod(
        {
          status: "active",
          activatedAt: new Date("2026-10-20T00:00:00.000Z"),
          deadlines: [
            new Date("2026-11-05T00:00:00.000Z"),
            null,
            new Date("2026-11-20T00:00:00.000Z"),
            new Date("2026-11-18T00:00:00.000Z"),
          ],
        },
        TODAY,
      ),
    ).toEqual({
      start: new Date("2026-10-20T00:00:00.000Z"),
      end: new Date("2026-11-20T00:00:00.000Z"),
    });
  });

  it("keeps today as the end for an active campaign when all deadlines are on or before today", () => {
    expect(
      campaignChartPeriod(
        {
          status: "active",
          activatedAt: new Date("2026-10-20T00:00:00.000Z"),
          deadlines: [
            new Date("2026-11-05T00:00:00.000Z"),
            new Date("2026-11-11T00:00:00.000Z"),
          ],
        },
        TODAY,
      ),
    ).toEqual({
      start: new Date("2026-10-20T00:00:00.000Z"),
      end: new Date("2026-11-11T00:00:00.000Z"),
    });
  });

  it("keeps completedAt as the end for a completed campaign even with later deadlines", () => {
    expect(
      campaignChartPeriod(
        {
          status: "completed",
          activatedAt: new Date("2026-09-01T00:00:00.000Z"),
          completedAt: new Date("2026-09-25T00:00:00.000Z"),
          deadlines: [new Date("2026-11-25T00:00:00.000Z")],
        },
        TODAY,
      ),
    ).toEqual({
      start: new Date("2026-09-01T00:00:00.000Z"),
      end: new Date("2026-09-25T00:00:00.000Z"),
    });
  });
});

describe("formatTargetDate", () => {
  it("formats a UTC date with day, short month, and year", () => {
    expect(
      formatTargetDate(new Date("2026-10-20T00:00:00.000Z"), "en-GB"),
    ).toBe("20 Oct 2026");
    expect(formatTargetDate("2026-10-20T00:00:00.000Z", "en-US")).toBe(
      "Oct 20, 2026",
    );
  });

  it("returns null when missing", () => {
    expect(formatTargetDate(null, "en-GB")).toBeNull();
  });
});
