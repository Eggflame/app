import { describe, expect, it } from "vitest";
import {
  campaignTotalClicks,
  clicksCountLabel,
  deliverableClicks,
  deliverableClicksLabel,
} from "./tracked-link-clicks";

describe("deliverableClicks", () => {
  it("maps a missing link to the untracked state", () => {
    expect(deliverableClicks(null)).toEqual({ tracked: false });
  });

  it("maps zero counters to zero clicks and zero excluded", () => {
    expect(deliverableClicks({ clickCount: 0, filteredClickCount: 0 })).toEqual(
      { tracked: true, clicks: 0, excluded: 0 },
    );
  });

  it("returns the filtered count and the excluded difference", () => {
    expect(
      deliverableClicks({ clickCount: 499, filteredClickCount: 412 }),
    ).toEqual({ tracked: true, clicks: 412, excluded: 87 });
  });
});

describe("deliverableClicksLabel", () => {
  it("labels the untracked state", () => {
    expect(deliverableClicksLabel({ tracked: false })).toBe("not tracked");
  });

  it("labels zero clicks without an excluded part", () => {
    expect(
      deliverableClicksLabel({ tracked: true, clicks: 0, excluded: 0 }),
    ).toBe("0 clicks");
  });

  it("labels a single surviving click in the singular", () => {
    expect(
      deliverableClicksLabel({ tracked: true, clicks: 1, excluded: 0 }),
    ).toBe("1 click");
  });

  it("appends the excluded count when bots were filtered out", () => {
    expect(
      deliverableClicksLabel({ tracked: true, clicks: 412, excluded: 87 }),
    ).toBe("412 clicks, 87 excluded as bots");
  });

  it("keeps the excluded part when every click was a bot", () => {
    expect(
      deliverableClicksLabel({ tracked: true, clicks: 0, excluded: 5 }),
    ).toBe("0 clicks, 5 excluded as bots");
  });

  it("formats both counts with thousands separators", () => {
    expect(
      deliverableClicksLabel({ tracked: true, clicks: 12040, excluded: 1096 }),
    ).toBe("12,040 clicks, 1,096 excluded as bots");
  });
});

describe("clicksCountLabel", () => {
  it("pluralises and formats the count", () => {
    expect(clicksCountLabel(1)).toBe("1 click");
    expect(clicksCountLabel(1204)).toBe("1,204 clicks");
  });
});

describe("campaignTotalClicks", () => {
  it("sums per-deliverable filtered counts, skipping untracked rows", () => {
    expect(
      campaignTotalClicks([
        { tracked: true, clicks: 412, excluded: 87 },
        { tracked: false },
        { tracked: true, clicks: 8, excluded: 0 },
      ]),
    ).toBe(420);
  });

  it("is zero for a campaign with no tracked links", () => {
    expect(campaignTotalClicks([{ tracked: false }])).toBe(0);
  });
});
