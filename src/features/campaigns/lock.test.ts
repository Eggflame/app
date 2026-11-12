import { describe, expect, it } from "vitest";
import { isCampaignLocked } from "./lock";

const ARCHIVED_AT = new Date("2026-03-01T00:00:00.000Z");

describe("isCampaignLocked", () => {
  it.each([
    ["a cancelled campaign", true, { status: "cancelled", archivedAt: null }],
    [
      "an archived campaign",
      true,
      { status: "completed", archivedAt: ARCHIVED_AT },
    ],
    [
      "a cancelled and archived campaign",
      true,
      { status: "cancelled", archivedAt: ARCHIVED_AT },
    ],
    [
      "an unarchived active campaign",
      false,
      { status: "active", archivedAt: null },
    ],
    ["a campaign with no archivedAt field", false, { status: "completed" }],
    ["a draft campaign", false, { status: "draft", archivedAt: null }],
  ])("treats %s as locked: %s", (_label, locked, campaign) => {
    expect(isCampaignLocked(campaign)).toBe(locked);
  });
});
