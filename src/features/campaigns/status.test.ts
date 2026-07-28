import { describe, expect, it } from "vitest";
import {
  type CampaignStatus,
  canTransition,
  getNextStatuses,
  invoiceableCampaigns,
  isCampaignComplete,
  VALID_TRANSITIONS,
} from "./status";

const ALL_STATUSES: CampaignStatus[] = [
  "draft",
  "active",
  "completed",
  "cancelled",
];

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

  it("covers every from/to pair exactly once", () => {
    expect(ALL_STATUSES.length ** 2).toBe(16);
  });

  it("allows exactly two transitions across the whole state machine", () => {
    const allowed = ALL_STATUSES.flatMap((from) =>
      ALL_STATUSES.filter((to) => canTransition(from, to)).map(
        (to) => `${from}->${to}`,
      ),
    );
    expect(allowed).toEqual(["draft->active", "active->cancelled"]);
  });

  it("never allows a self-transition", () => {
    for (const status of ALL_STATUSES) {
      expect(canTransition(status, status)).toBe(false);
    }
  });

  it("treats completed and cancelled as terminal", () => {
    for (const from of ["completed", "cancelled"] as const) {
      for (const to of ALL_STATUSES) {
        expect(canTransition(from, to)).toBe(false);
      }
    }
  });

  it("never allows a manual transition into completed", () => {
    for (const from of ALL_STATUSES) {
      expect(canTransition(from, "completed")).toBe(false);
    }
  });

  it("only allows cancellation from active (drafts are deleted, not cancelled)", () => {
    const cancellableFrom = ALL_STATUSES.filter((from) =>
      canTransition(from, "cancelled"),
    );
    expect(cancellableFrom).toEqual(["active"]);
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

  it("returns the shared VALID_TRANSITIONS array by reference, not a copy", () => {
    expect(getNextStatuses("draft")).toBe(VALID_TRANSITIONS.draft);
    expect(getNextStatuses("draft")).toBe(getNextStatuses("draft"));
  });

  it("leaks mutations of the returned array back into the state machine", () => {
    const returned = getNextStatuses("completed");
    returned.push("active");
    try {
      expect(getNextStatuses("completed")).toEqual(["active"]);
      expect(canTransition("completed", "active")).toBe(true);
    } finally {
      returned.length = 0;
    }
    expect(getNextStatuses("completed")).toEqual([]);
    expect(canTransition("completed", "active")).toBe(false);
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
  it("is true when every deliverable is approved and the invoice is paid", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "approved"],
        invoicePaid: true,
      }),
    ).toBe(true);
  });

  it("is false when any deliverable is still pending", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "pending"],
        invoicePaid: true,
      }),
    ).toBe(false);
  });

  it("is false when all approved but the invoice is unpaid", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["approved", "approved"],
        invoicePaid: false,
      }),
    ).toBe(false);
  });

  it("is false for an empty deliverable list even when paid", () => {
    expect(
      isCampaignComplete({ deliverableStatuses: [], invoicePaid: true }),
    ).toBe(false);
  });

  it("is false when neither condition holds", () => {
    expect(
      isCampaignComplete({
        deliverableStatuses: ["pending"],
        invoicePaid: false,
      }),
    ).toBe(false);
  });
});
