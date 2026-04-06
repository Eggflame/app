import { describe, expect, it } from "vitest";
import { CampaignStatus, canTransition, getNextStatuses } from "../status";

describe("canTransition", () => {
  it("allows draft → active", () => {
    expect(canTransition(CampaignStatus.draft, CampaignStatus.active)).toBe(
      true,
    );
  });

  it("allows active → completed", () => {
    expect(canTransition(CampaignStatus.active, CampaignStatus.completed)).toBe(
      true,
    );
  });

  it("rejects draft → completed (skip not allowed)", () => {
    expect(canTransition(CampaignStatus.draft, CampaignStatus.completed)).toBe(
      false,
    );
  });

  it("rejects completed → draft (no backwards)", () => {
    expect(canTransition(CampaignStatus.completed, CampaignStatus.draft)).toBe(
      false,
    );
  });

  it("rejects completed → active (no backwards)", () => {
    expect(canTransition(CampaignStatus.completed, CampaignStatus.active)).toBe(
      false,
    );
  });

  it("rejects self-transitions", () => {
    for (const status of Object.values(CampaignStatus)) {
      expect(canTransition(status, status)).toBe(false);
    }
  });
});

describe("getNextStatuses", () => {
  it("draft can go to active", () => {
    expect(getNextStatuses(CampaignStatus.draft)).toEqual([
      CampaignStatus.active,
    ]);
  });

  it("active can go to completed", () => {
    expect(getNextStatuses(CampaignStatus.active)).toEqual([
      CampaignStatus.completed,
    ]);
  });

  it("completed has no next statuses", () => {
    expect(getNextStatuses(CampaignStatus.completed)).toEqual([]);
  });
});
