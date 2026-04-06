import { describe, expect, it } from "vitest";
import { CampaignStatus, canTransition, getNextStatuses } from "../status";

describe("canTransition", () => {
  it("allows draft → confirmed", () => {
    expect(canTransition(CampaignStatus.draft, CampaignStatus.confirmed)).toBe(
      true,
    );
  });

  it("allows confirmed → active", () => {
    expect(canTransition(CampaignStatus.confirmed, CampaignStatus.active)).toBe(
      true,
    );
  });

  it("allows active → completed", () => {
    expect(canTransition(CampaignStatus.active, CampaignStatus.completed)).toBe(
      true,
    );
  });

  it("rejects draft → active (skip not allowed)", () => {
    expect(canTransition(CampaignStatus.draft, CampaignStatus.active)).toBe(
      false,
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

  it("rejects active → confirmed (no backwards)", () => {
    expect(canTransition(CampaignStatus.active, CampaignStatus.confirmed)).toBe(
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
  it("draft can go to confirmed", () => {
    expect(getNextStatuses(CampaignStatus.draft)).toEqual([
      CampaignStatus.confirmed,
    ]);
  });

  it("confirmed can go to active", () => {
    expect(getNextStatuses(CampaignStatus.confirmed)).toEqual([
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
