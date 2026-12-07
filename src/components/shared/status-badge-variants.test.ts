import { describe, expect, it } from "vitest";
import { resolveStatusTone } from "./status-badge-variants";

describe("resolveStatusTone", () => {
  it.each([
    ["draft", "not-started"],
    ["paid", "done"],
    ["cancelled", "stopped"],
    ["void", "stopped"],
    ["overdue", "late"],
    ["expired", "late"],
    ["failed", "failed"],
    ["uncollectible", "failed"],
  ] as const)("reads a bare %s as %s", (status, tone) => {
    expect(resolveStatusTone(status)).toBe(tone);
  });

  it("is case-insensitive", () => {
    expect(resolveStatusTone("PAID")).toBe("done");
    expect(resolveStatusTone("Overdue")).toBe("late");
  });

  it("treats an unknown status as running", () => {
    expect(resolveStatusTone("some_unmapped_status")).toBe("running");
  });
});
