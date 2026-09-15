import { describe, expect, it } from "vitest";
import { toDeliverablePublication } from "@/features/deliverables/publication";

const channel = {
  platform: "youtube" as const,
  handle: "@creator",
  url: "https://youtube.com/@creator",
};

describe("toDeliverablePublication", () => {
  it("returns null when there is no deliverable", () => {
    expect(toDeliverablePublication(null)).toBeNull();
  });

  it("returns null for a deliverable that was never published", () => {
    expect(
      toDeliverablePublication({
        publishedUrl: null,
        publishedAt: null,
        channel: null,
      }),
    ).toBeNull();
  });

  it("returns null when the channel is set but nothing was published", () => {
    expect(
      toDeliverablePublication({
        publishedUrl: null,
        publishedAt: null,
        channel,
      }),
    ).toBeNull();
  });

  it("returns null when only one half of the publication fact is present", () => {
    expect(
      toDeliverablePublication({
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAt: null,
        channel,
      }),
    ).toBeNull();
    expect(
      toDeliverablePublication({
        publishedUrl: null,
        publishedAt: new Date("2026-01-05T10:00:00Z"),
        channel,
      }),
    ).toBeNull();
  });

  it("surfaces url, timestamp and channel for a published deliverable", () => {
    const publishedAt = new Date("2026-01-05T10:00:00Z");

    expect(
      toDeliverablePublication({
        publishedUrl: "https://youtube.com/watch?v=1",
        publishedAt,
        channel,
      }),
    ).toEqual({
      url: "https://youtube.com/watch?v=1",
      publishedAt,
      channel,
    });
  });

  it("keeps a legacy publication without a channel published", () => {
    const publishedAt = new Date("2025-03-01T08:30:00Z");

    expect(
      toDeliverablePublication({
        publishedUrl: "https://example.com/post",
        publishedAt,
        channel: null,
      }),
    ).toEqual({
      url: "https://example.com/post",
      publishedAt,
      channel: null,
    });
  });
});
