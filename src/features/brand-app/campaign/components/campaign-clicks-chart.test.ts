import { describe, expect, it } from "vitest";
import {
  getXAxisEdgeLabelVisibility,
  minEdgeGapDays,
} from "./campaign-clicks-chart";

describe("campaign clicks chart x-axis edge label spacing", () => {
  it("computes minimum day gap from rendered plot width", () => {
    expect(minEdgeGapDays(17, 291)).toBe(4);
    expect(minEdgeGapDays(17, 948)).toBe(2);
    expect(minEdgeGapDays(29, 291)).toBe(7);
    expect(minEdgeGapDays(1, 291)).toBe(Number.POSITIVE_INFINITY);
    expect(minEdgeGapDays(17, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it("hides the start label on a phone when Today sits too close to the start", () => {
    expect(
      getXAxisEdgeLabelVisibility({
        dayCount: 17,
        todayIndex: 2,
        plotWidthPx: 291,
      }),
    ).toEqual({ showStartLabel: false, showEndLabel: true });
  });

  it("keeps both edge labels on desktop for the same campaign when there is room", () => {
    expect(
      getXAxisEdgeLabelVisibility({
        dayCount: 17,
        todayIndex: 2,
        plotWidthPx: 948,
      }),
    ).toEqual({ showStartLabel: true, showEndLabel: true });
  });

  it("hides the end label on a phone when Today sits too close to the end", () => {
    expect(
      getXAxisEdgeLabelVisibility({
        dayCount: 17,
        todayIndex: 15,
        plotWidthPx: 291,
      }),
    ).toEqual({ showStartLabel: true, showEndLabel: false });
  });

  it("shows both edge labels on a phone when Today is far from both edges", () => {
    expect(
      getXAxisEdgeLabelVisibility({
        dayCount: 29,
        todayIndex: 18,
        plotWidthPx: 291,
      }),
    ).toEqual({ showStartLabel: true, showEndLabel: true });
  });

  it("never duplicates the edge label when Today is the first or last day", () => {
    expect(
      getXAxisEdgeLabelVisibility({
        dayCount: 17,
        todayIndex: 0,
        plotWidthPx: 291,
      }),
    ).toEqual({ showStartLabel: false, showEndLabel: true });
    expect(
      getXAxisEdgeLabelVisibility({
        dayCount: 17,
        todayIndex: 16,
        plotWidthPx: 291,
      }),
    ).toEqual({ showStartLabel: true, showEndLabel: false });
  });

  it("shows both edge labels when Today is outside the range and plot is wide enough", () => {
    expect(
      getXAxisEdgeLabelVisibility({
        dayCount: 17,
        todayIndex: -1,
        plotWidthPx: 291,
      }),
    ).toEqual({ showStartLabel: true, showEndLabel: true });
  });
});
