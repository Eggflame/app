import { describe, expect, it } from "vitest";
import { badgeVariants } from "@/components/ui/badge-variants";
import {
  resolveStatusTone,
  resolveStatusVisual,
  type StatusTone,
  toneVisual,
} from "./status-badge-variants";

const TONES: StatusTone[] = [
  "not-started",
  "running",
  "done",
  "stopped",
  "late",
  "failed",
  "yours",
  "yours-late",
];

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

describe("status looks", () => {
  it("gives each stage its own icon", () => {
    const stages: StatusTone[] = ["not-started", "running", "done", "stopped"];
    const icons = stages.map((tone) => toneVisual(tone).icon);
    expect(icons).toEqual(["dashed", "half", "check", "slash"]);
  });

  it("draws a draft and a cancelled thing differently in outline, fill and icon", () => {
    const draft = badgeVariants({ variant: toneVisual("not-started").variant });
    const cancelled = badgeVariants({ variant: toneVisual("stopped").variant });
    expect(draft).toContain("border-dashed");
    expect(draft).toContain("bg-transparent");
    expect(cancelled).toContain("bg-foreground/10");
    expect(cancelled).not.toContain("border-dashed");
    expect(toneVisual("not-started").icon).not.toBe(toneVisual("stopped").icon);
  });

  it("shows late in red with a clock, never in amber", () => {
    const { variant, icon } = resolveStatusVisual("overdue");
    expect(icon).toBe("clock");
    expect(badgeVariants({ variant })).toContain("text-destructive");
    for (const tone of TONES) {
      expect(
        badgeVariants({ variant: toneVisual(tone).variant }),
      ).not.toContain("warning");
    }
  });

  it("keeps the solid fill for what waits on the reader", () => {
    const solid = TONES.filter((tone) => {
      const classes = badgeVariants({
        variant: toneVisual(tone).variant,
      }).split(" ");
      return (
        classes.includes("bg-foreground") || classes.includes("bg-destructive")
      );
    });
    expect(solid).toEqual(["yours", "yours-late"]);
  });

  it("leaves running and done without a fill, so exceptions stand out", () => {
    for (const tone of ["running", "done"] as const) {
      expect(badgeVariants({ variant: toneVisual(tone).variant })).toContain(
        "bg-transparent",
      );
    }
  });
});
