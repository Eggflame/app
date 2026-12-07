import { describe, expect, it } from "vitest";
import { formatTotalLines } from "./work-stats";

describe("WorkStats", () => {
  it("shows a zero in the creator's currency when nothing is due", () => {
    expect(formatTotalLines([], "EUR", "en-US")).toEqual(["€0.00"]);
  });
});
