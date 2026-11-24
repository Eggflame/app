import { describe, expect, it } from "vitest";
import {
  dailyClicksWindowStart,
  fillDailyClicks,
  fillDailyClicksForPeriod,
  fillFilteredDailyClicksForPeriod,
} from "./tracked-link-daily-clicks";

const TODAY = new Date("2026-11-16T12:00:00.000Z");

function row(day: string, clickCount: number, filteredClickCount: number) {
  return {
    day: new Date(`${day}T00:00:00.000Z`),
    clickCount,
    filteredClickCount,
  };
}

describe("fillDailyClicks", () => {
  it("returns 28 zero days ending today, oldest first, when there are no rows", () => {
    const days = fillDailyClicks([], TODAY);
    expect(days).toHaveLength(28);
    expect(days[0]).toEqual({ day: "2026-10-20", clicks: 0, excluded: 0 });
    expect(days[27]).toEqual({ day: "2026-11-16", clicks: 0, excluded: 0 });
  });

  it("places each row on its UTC day and fills missing days with zero", () => {
    const days = fillDailyClicks(
      [row("2026-11-16", 7, 5), row("2026-11-14", 3, 3)],
      TODAY,
    );
    expect(days.slice(-3)).toEqual([
      { day: "2026-11-14", clicks: 3, excluded: 0 },
      { day: "2026-11-15", clicks: 0, excluded: 0 },
      { day: "2026-11-16", clicks: 5, excluded: 2 },
    ]);
  });

  it("keeps the first window day and ignores rows older than the window", () => {
    const days = fillDailyClicks(
      [row("2026-10-19", 9, 9), row("2026-10-20", 4, 1)],
      TODAY,
    );
    expect(days[0]).toEqual({ day: "2026-10-20", clicks: 1, excluded: 3 });
    expect(days.reduce((sum, d) => sum + d.clicks, 0)).toBe(1);
  });

  it.each([
    { label: "late in the UTC day", today: "2026-11-16T23:59:59.999Z" },
    { label: "at UTC midnight", today: "2026-11-16T00:00:00.000Z" },
    { label: "with a western offset", today: "2026-11-15T20:30:00-08:00" },
    { label: "with an eastern offset", today: "2026-11-17T05:00:00+09:00" },
  ])("buckets today by its UTC day $label", ({ today }) => {
    const days = fillDailyClicks([row("2026-11-16", 2, 2)], new Date(today));
    expect(days[27]).toEqual({ day: "2026-11-16", clicks: 2, excluded: 0 });
  });
});

describe("dailyClicksWindowStart", () => {
  it("is UTC midnight 27 days before today", () => {
    expect(
      dailyClicksWindowStart(new Date("2026-11-16T23:00:00-05:00")),
    ).toEqual(new Date("2026-10-21T00:00:00.000Z"));
  });
});

describe("fillDailyClicksForPeriod", () => {
  it("fills every UTC day from start to end inclusive and ignores out-of-range rows", () => {
    const days = fillDailyClicksForPeriod(
      [
        row("2026-10-19", 5, 5),
        row("2026-10-20", 10, 8),
        row("2026-10-22", 4, 4),
        row("2026-10-23", 9, 9),
      ],
      new Date("2026-10-20T14:00:00.000Z"),
      new Date("2026-10-22T02:00:00.000Z"),
    );

    expect(days).toEqual([
      { day: "2026-10-20", clicks: 8, excluded: 2 },
      { day: "2026-10-21", clicks: 0, excluded: 0 },
      { day: "2026-10-22", clicks: 4, excluded: 0 },
    ]);
  });

  it("returns a single day when start and end fall on the same UTC day", () => {
    const days = fillDailyClicksForPeriod(
      [row("2026-10-20", 3, 2)],
      new Date("2026-10-20T00:00:00.000Z"),
      new Date("2026-10-20T23:59:59.999Z"),
    );

    expect(days).toEqual([{ day: "2026-10-20", clicks: 2, excluded: 1 }]);
  });

  it("returns an empty array when end is before start", () => {
    expect(
      fillDailyClicksForPeriod(
        [],
        new Date("2026-10-25T00:00:00.000Z"),
        new Date("2026-10-20T00:00:00.000Z"),
      ),
    ).toEqual([]);
  });
});

describe("fillFilteredDailyClicksForPeriod", () => {
  it("fills filtered counts across a UTC date range without raw clickCount", () => {
    const days = fillFilteredDailyClicksForPeriod(
      [
        { day: new Date("2026-10-20T00:00:00.000Z"), filteredClickCount: 12 },
        { day: new Date("2026-10-22T00:00:00.000Z"), filteredClickCount: 5 },
      ],
      new Date("2026-10-20T00:00:00.000Z"),
      new Date("2026-10-22T00:00:00.000Z"),
    );

    expect(days).toEqual([
      { day: "2026-10-20", clicks: 12 },
      { day: "2026-10-21", clicks: 0 },
      { day: "2026-10-22", clicks: 5 },
    ]);
  });

  it("returns an empty array when end is before start", () => {
    expect(
      fillFilteredDailyClicksForPeriod(
        [],
        new Date("2026-11-05T00:00:00.000Z"),
        new Date("2026-11-01T00:00:00.000Z"),
      ),
    ).toEqual([]);
  });
});
