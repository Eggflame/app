import { describe, expect, it, vi } from "vitest";
import { releasePlan } from "./release-task-phases";
import { planDigest } from "./release-tasks";

vi.mock("@/lib/logger");
vi.mock("@/lib/prisma");

const task = (id: string, count: number) => ({
  id,
  hash: "0".repeat(64),
  change: "creates an index" as const,
  count,
});

describe("releasePlan", () => {
  it("A release needs no approval for its data when every pending task plans 0 changes.", () => {
    const planned = [task("0001-a", 0), task("0002-b", 0)];
    expect(releasePlan(planned)).toEqual({
      releasePlanDigest: planDigest(planned),
      releasePlanTasks: [
        { id: "0001-a", change: "creates an index" },
        { id: "0002-b", change: "creates an index" },
      ],
      releasePlanWrites: 0,
    });
  });

  it("counts each task that would change data once, whatever its count", () => {
    expect(
      releasePlan([task("0001-a", 0), task("0002-b", 1), task("0003-c", 40)])
        .releasePlanWrites,
    ).toBe(2);
  });
});
