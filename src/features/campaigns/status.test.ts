import { describe, expect, it } from "vitest";
import { invoiceableCampaigns, isCampaignComplete } from "./status";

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
