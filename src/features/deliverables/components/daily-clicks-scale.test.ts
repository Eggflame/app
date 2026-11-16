import { describe, expect, it } from "vitest";
import { dailyClicksScaleMax } from "./daily-clicks-scale";

describe("dailyClicksScaleMax", () => {
  it.each([
    [0, 5],
    [1, 5],
    [5, 5],
    [6, 10],
    [10, 10],
    [11, 25],
    [26, 50],
    [51, 100],
    [101, 250],
    [251, 500],
    [999, 1000],
    [1001, 2500],
    [2501, 5000],
    [5001, 10000],
    [10001, 25000],
  ])("rounds a peak of %i up to %i", (peak, max) => {
    expect(dailyClicksScaleMax(peak)).toBe(max);
  });
});
