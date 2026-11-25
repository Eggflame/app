import { describe, expect, it } from "vitest";
import {
  bulkDeliverableIdsSchema,
  deliverableIdSchema,
  editDeliverableBriefSchema,
  markDeliverablePublishedSchema,
  trackedLinkDestinationSchema,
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

  it("accepts an optional or null YYYY-MM-DD deadline and rejects invalid strings", () => {
    expect(
      editDeliverableBriefSchema.safeParse({
        deliverableId: "del_1",
        description: "Brief",
        deadline: "2026-11-20",
      }).success,
    ).toBe(true);
    expect(
      editDeliverableBriefSchema.safeParse({
        deliverableId: "del_1",
        description: "Brief",
        deadline: null,
      }).success,
    ).toBe(true);
    expect(
      editDeliverableBriefSchema.safeParse({
        deliverableId: "del_1",
        description: "Brief",
        deadline: "20-11-2026",
      }).success,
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

describe("trackedLinkDestinationSchema", () => {
  const parse = (destinationUrl: string) =>
    trackedLinkDestinationSchema.safeParse({
      deliverableId: "del_1",
      destinationUrl,
    });

  it("prepends https to a bare domain", () => {
    const result = parse("example.com/launch");
    expect(result.success).toBe(true);
    expect(result.data?.destinationUrl).toBe("https://example.com/launch");
  });

  it("keeps an explicit scheme and trims whitespace", () => {
    expect(parse("  http://brand.test/x ").data?.destinationUrl).toBe(
      "http://brand.test/x",
    );
  });

  it("rejects a non-web scheme", () => {
    expect(parse("ftp://example.com").success).toBe(false);
  });

  it("rejects a value without a dotted host", () => {
    const result = parse("asd");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Enter a valid destination URL",
    );
  });

  it("rejects an empty value", () => {
    expect(parse("").success).toBe(false);
  });
});

describe("markDeliverablePublishedSchema", () => {
  it("normalizes the post URL", () => {
    const result = markDeliverablePublishedSchema.safeParse({
      deliverableId: "del_1",
      publishedUrl: "youtube.com/watch?v=abc",
    });
    expect(result.data?.publishedUrl).toBe("https://youtube.com/watch?v=abc");
  });
});
