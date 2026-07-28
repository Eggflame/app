import { describe, expect, it } from "vitest";
import {
  bulkDeliverableIdsSchema,
  deliverableIdSchema,
  editDeliverableBriefSchema,
} from "./schema";

function ids(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `del_${i}`);
}

describe("deliverableIdSchema", () => {
  it("accepts a non-empty id", () => {
    expect(
      deliverableIdSchema.safeParse({ deliverableId: "del_1" }).success,
    ).toBe(true);
  });

  it("rejects an empty id", () => {
    const result = deliverableIdSchema.safeParse({ deliverableId: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Deliverable is required");
  });
});

describe("editDeliverableBriefSchema", () => {
  it("allows an empty description (clearing the brief)", () => {
    expect(
      editDeliverableBriefSchema.safeParse({
        deliverableId: "del_1",
        description: "",
      }).success,
    ).toBe(true);
  });

  it("requires the description key", () => {
    expect(
      editDeliverableBriefSchema.safeParse({ deliverableId: "del_1" }).success,
    ).toBe(false);
  });
});

describe("bulkDeliverableIdsSchema", () => {
  it("rejects an empty selection", () => {
    expect(
      bulkDeliverableIdsSchema.safeParse({ deliverableIds: [] }).success,
    ).toBe(false);
  });

  it("accepts a single id", () => {
    expect(
      bulkDeliverableIdsSchema.safeParse({ deliverableIds: ids(1) }).success,
    ).toBe(true);
  });

  it("accepts exactly 200 ids", () => {
    expect(
      bulkDeliverableIdsSchema.safeParse({ deliverableIds: ids(200) }).success,
    ).toBe(true);
  });

  it("rejects 201 ids", () => {
    expect(
      bulkDeliverableIdsSchema.safeParse({ deliverableIds: ids(201) }).success,
    ).toBe(false);
  });

  it("rejects a selection containing an empty id", () => {
    const result = bulkDeliverableIdsSchema.safeParse({
      deliverableIds: ["del_1", ""],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["deliverableIds", 1]);
  });
});
