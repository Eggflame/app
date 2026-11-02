import { describe, expect, it } from "vitest";
import {
  findBrokenReferences,
  formatBrokenReference,
} from "@/scripts/find-broken-references";

describe("findBrokenReferences", () => {
  it("returns nothing when every reference resolves", () => {
    expect(
      findBrokenReferences([
        {
          collection: "Payout",
          relation: "Campaign",
          documents: [{ id: "pay_1", ref: "cmp_1" }],
          existingIds: new Set(["cmp_1"]),
        },
      ]),
    ).toEqual([]);
  });

  it("skips an optional reference that is not set", () => {
    expect(
      findBrokenReferences([
        {
          collection: "Payout",
          relation: "CampaignLineItem",
          documents: [{ id: "pay_1", ref: null }],
          existingIds: new Set(),
        },
      ]),
    ).toEqual([]);
  });

  it("reports every reference to a missing document across checks", () => {
    expect(
      findBrokenReferences([
        {
          collection: "Payout",
          relation: "Campaign",
          documents: [
            { id: "pay_1", ref: "cmp_1" },
            { id: "pay_2", ref: "cmp_gone" },
          ],
          existingIds: new Set(["cmp_1"]),
        },
        {
          collection: "SelfBilledInvoice",
          relation: "Payout",
          documents: [{ id: "sbi_1", ref: "pay_gone" }],
          existingIds: new Set(["pay_1", "pay_2"]),
        },
      ]),
    ).toEqual([
      {
        collection: "Payout",
        documentId: "pay_2",
        relation: "Campaign",
        missingId: "cmp_gone",
      },
      {
        collection: "SelfBilledInvoice",
        documentId: "sbi_1",
        relation: "Payout",
        missingId: "pay_gone",
      },
    ]);
  });
});

describe("formatBrokenReference", () => {
  it("prints the collection, document id, relation and missing id", () => {
    expect(
      formatBrokenReference({
        collection: "Payout",
        documentId: "pay_2",
        relation: "Campaign",
        missingId: "cmp_gone",
      }),
    ).toBe("Payout pay_2 -> Campaign cmp_gone");
  });
});
