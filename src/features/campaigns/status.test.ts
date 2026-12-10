import { describe, expect, it } from "vitest";
import {
  type CampaignStatus,
  canTransition,
  getNextStatuses,
  invoiceableCampaigns,
} from "./status";

describe("canTransition", () => {
  it.each<[CampaignStatus, CampaignStatus, boolean]>([
    ["draft", "draft", false],
    ["draft", "active", true],
    ["draft", "completed", false],
    ["draft", "cancelled", false],
    ["active", "draft", false],
    ["active", "active", false],
    ["active", "completed", false],
    ["active", "cancelled", true],
    ["completed", "draft", false],
    ["completed", "active", false],
    ["completed", "completed", false],
    ["completed", "cancelled", false],
    ["cancelled", "draft", false],
    ["cancelled", "active", false],
    ["cancelled", "completed", false],
    ["cancelled", "cancelled", false],
  ])("%s -> %s is %s", (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected);
  });
});

describe("getNextStatuses", () => {
  it.each<[CampaignStatus, CampaignStatus[]]>([
    ["draft", ["active"]],
    ["active", ["cancelled"]],
    ["completed", []],
    ["cancelled", []],
  ])("returns %s -> %j", (status, expected) => {
    expect(getNextStatuses(status)).toEqual(expected);
  });
});

describe("invoiceableCampaigns", () => {
  it.each([
    ["draft", false],
    ["active", true],
    ["completed", true],
    ["cancelled", false],
  ])("status %s -> kept: %s", (status, kept) => {
    const out = invoiceableCampaigns([{ id: "1", status }]);
    expect(out.length).toBe(kept ? 1 : 0);
  });
});
