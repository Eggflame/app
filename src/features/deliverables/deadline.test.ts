import { describe, expect, it } from "vitest";
import { isDeliverableOverdue } from "./deadline";

const DEADLINE = new Date("2026-11-15T00:00:00.000Z");

describe("isDeliverableOverdue", () => {
  it("is false before the deadline day when unpublished", () => {
    expect(
      isDeliverableOverdue(
        { deadline: DEADLINE, publishedUrl: null },
        new Date("2026-11-14T23:59:59.000Z"),
      ),
    ).toBe(false);
  });

  it("is false on the deadline day when unpublished", () => {
    expect(
      isDeliverableOverdue(
        { deadline: DEADLINE, publishedUrl: null },
        new Date("2026-11-15T00:00:00.000Z"),
      ),
    ).toBe(false);
    expect(
      isDeliverableOverdue(
        { deadline: DEADLINE, publishedUrl: null },
        new Date("2026-11-15T23:59:59.000Z"),
      ),
    ).toBe(false);
  });

  it("is true after the deadline day when unpublished", () => {
    expect(
      isDeliverableOverdue(
        { deadline: DEADLINE, publishedUrl: null },
        new Date("2026-11-16T00:00:00.000Z"),
      ),
    ).toBe(true);
    expect(
      isDeliverableOverdue(
        { deadline: "2026-11-15T00:00:00.000Z", publishedUrl: "   " },
        new Date("2026-11-20T12:00:00.000Z"),
      ),
    ).toBe(true);
  });

  it("is always false when published, even after the deadline day", () => {
    const published = {
      deadline: DEADLINE,
      publishedUrl: "https://youtube.com/watch?v=1",
    };
    expect(
      isDeliverableOverdue(published, new Date("2026-11-14T12:00:00.000Z")),
    ).toBe(false);
    expect(
      isDeliverableOverdue(published, new Date("2026-11-15T12:00:00.000Z")),
    ).toBe(false);
    expect(
      isDeliverableOverdue(published, new Date("2026-11-16T00:00:00.000Z")),
    ).toBe(false);
  });

  it("is false when there is no deadline", () => {
    expect(
      isDeliverableOverdue(
        { deadline: null, publishedUrl: null },
        new Date("2026-11-20T12:00:00.000Z"),
      ),
    ).toBe(false);
  });
  it("is false after the deadline day when approved without a post", () => {
    expect(
      isDeliverableOverdue(
        { deadline: DEADLINE, publishedUrl: null, status: "approved" },
        new Date("2026-11-16T00:00:00.000Z"),
      ),
    ).toBe(false);
    expect(
      isDeliverableOverdue(
        { deadline: DEADLINE, publishedUrl: null, status: "pending" },
        new Date("2026-11-16T00:00:00.000Z"),
      ),
    ).toBe(true);
  });
});
