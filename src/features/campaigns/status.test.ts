import { describe, expect, it } from "vitest";
import {
  CampaignStatus,
  canTransition,
  getNextStatuses,
  invoiceableCampaigns,
  isCampaignComplete,
} from "./status";

const ALL_STATUSES = Object.values(CampaignStatus);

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

  it("agrees with canTransition for every pair", () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        expect(getNextStatuses(from).includes(to)).toBe(
          canTransition(from, to),
        );
      }
    }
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

  it("filters across a mixed batch", () => {
    const ids = invoiceableCampaigns([
      { id: "a", status: "draft" },
      { id: "b", status: "active" },
      { id: "c", status: "cancelled" },
      { id: "d", status: "completed" },
    ]).map((c) => c.id);
    expect(ids).toEqual(["b", "d"]);
  });
});

describe("isCampaignComplete", () => {
  it("is true when every deliverable is approved, the invoice is paid, and every payout is released", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "approved"],
        invoicePaid: true,
        lineItemPayoutsReleased: [[true], [true]],
      }),
    ).toBe(true);
  });

  it("is false when any deliverable is still pending", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "pending"],
        invoicePaid: true,
        lineItemPayoutsReleased: [[true], [true]],
      }),
    ).toBe(false);
  });

  it("is false when all approved but the invoice is unpaid", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "approved"],
        invoicePaid: false,
        lineItemPayoutsReleased: [[true], [true]],
      }),
    ).toBe(false);
  });

  it("is false for an empty deliverable list even when paid", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: [],
        invoicePaid: true,
        lineItemPayoutsReleased: [],
      }),
    ).toBe(false);
  });

  it("is false when neither condition holds", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["pending"],
        invoicePaid: false,
        lineItemPayoutsReleased: [[false]],
      }),
    ).toBe(false);
  });

  it("is false when a line item's only payout was released and then fully reversed", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "approved"],
        invoicePaid: true,
        lineItemPayoutsReleased: [[true], [false]],
      }),
    ).toBe(false);
  });

  it("is false when a line item has no payout at all", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "approved"],
        invoicePaid: true,
        lineItemPayoutsReleased: [[true], []],
      }),
    ).toBe(false);
  });

  it("is false when a payout is still pending release", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "approved"],
        invoicePaid: true,
        lineItemPayoutsReleased: [[true], [false]],
      }),
    ).toBe(false);
  });

  it("is false when there are no payouts even though everything else is done", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved"],
        invoicePaid: true,
        lineItemPayoutsReleased: [],
      }),
    ).toBe(false);
  });
});
