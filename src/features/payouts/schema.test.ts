import { describe, expect, it } from "vitest";
import {
  bulkReleasePayoutIdsSchema,
  releaseSinglePayoutSchema,
} from "./schema";

function ids(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `po_${i}`);
}

describe("releaseSinglePayoutSchema", () => {
  it("accepts a non-empty payout id", () => {
    expect(
      releaseSinglePayoutSchema.safeParse({ payoutId: "po_1" }).success,
    ).toBe(true);
  });

  it("rejects an empty payout id", () => {
    const result = releaseSinglePayoutSchema.safeParse({ payoutId: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Payout ID is required");
  });
});

describe("bulkReleasePayoutIdsSchema", () => {
  it("rejects an empty selection", () => {
    expect(
      bulkReleasePayoutIdsSchema.safeParse({ payoutIds: [] }).success,
    ).toBe(false);
  });

  it("accepts a single id", () => {
    expect(
      bulkReleasePayoutIdsSchema.safeParse({ payoutIds: ids(1) }).success,
    ).toBe(true);
  });

  it("accepts exactly 200 ids", () => {
    expect(
      bulkReleasePayoutIdsSchema.safeParse({ payoutIds: ids(200) }).success,
    ).toBe(true);
  });

  it("rejects 201 ids", () => {
    expect(
      bulkReleasePayoutIdsSchema.safeParse({ payoutIds: ids(201) }).success,
    ).toBe(false);
  });

  it("rejects a selection containing an empty id", () => {
    const result = bulkReleasePayoutIdsSchema.safeParse({
      payoutIds: ["po_1", ""],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["payoutIds", 1]);
  });
});
