import { describe, expect, it } from "vitest";
import {
  filterCampaignsByView,
  parseCampaignView,
  resolveCampaignView,
} from "./campaign-view";

describe("parseCampaignView", () => {
  it("accepts the two views", () => {
    expect(parseCampaignView("current")).toBe("current");
    expect(parseCampaignView("archived")).toBe("archived");
  });

  it("rejects anything else", () => {
    expect(parseCampaignView("all")).toBeNull();
    expect(parseCampaignView(null)).toBeNull();
    expect(parseCampaignView(undefined)).toBeNull();
  });
});

describe("resolveCampaignView", () => {
  it("prefers a valid URL value over the stored value", () => {
    expect(resolveCampaignView("current", "archived")).toBe("current");
    expect(resolveCampaignView("archived", null)).toBe("archived");
  });

  it("falls back to the stored value when the URL value is missing or invalid", () => {
    expect(resolveCampaignView(null, "archived")).toBe("archived");
    expect(resolveCampaignView("bogus", "archived")).toBe("archived");
  });

  it("defaults to current", () => {
    expect(resolveCampaignView(null, null)).toBe("current");
    expect(resolveCampaignView("bogus", "bogus")).toBe("current");
  });
});

describe("filterCampaignsByView", () => {
  const rows = [
    { id: "a", archived: false },
    { id: "b", archived: true },
    { id: "c", archived: false },
  ];

  it("keeps only rows that are not archived for current", () => {
    expect(filterCampaignsByView(rows, "current").map((row) => row.id)).toEqual(
      ["a", "c"],
    );
  });

  it("keeps only archived rows for archived", () => {
    expect(
      filterCampaignsByView(rows, "archived").map((row) => row.id),
    ).toEqual(["b"]);
  });
});
