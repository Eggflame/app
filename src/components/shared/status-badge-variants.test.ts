import { describe, expect, it } from "vitest";
import { badgeVariants } from "@/components/ui/badge-variants";
import {
  resolveStatusTone,
  resolveStatusVisual,
  type StatusTone,
} from "./status-badge-variants";

const EVERY_STATUS = [
  "draft",
  "awaiting_payment",
  "unverified",
  "void",
  "not_set_up",
  "active",
  "open",
  "pending",
  "in_progress",
  "submitted",
  "invited",
  "incomplete",
  "onboarding",
  "completed",
  "paid",
  "released",
  "approved",
  "published",
  "accepted",
  "verified",
  "set_up",
  "paused",
  "revision",
  "overdue",
  "stripe_pending",
  "canceled",
  "cancelled",
  "rejected",
  "expired",
  "failed",
  "uncollectible",
  "archived",
];

describe("resolveStatusTone", () => {
  it("gives pre-state and in-flight statuses the neutral tone", () => {
    for (const status of [
      "draft",
      "awaiting_payment",
      "unverified",
      "void",
      "not_set_up",
      "active",
      "open",
      "pending",
      "in_progress",
      "submitted",
      "invited",
      "incomplete",
      "onboarding",
      "archived",
    ]) {
      expect(resolveStatusTone(status)).toBe("neutral");
    }
  });

  it("gives an uncollectible invoice the neutral tone", () => {
    expect(resolveStatusTone("uncollectible")).toBe("neutral");
  });

  it("gives terminal-positive statuses the ok tone", () => {
    for (const status of [
      "completed",
      "paid",
      "released",
      "approved",
      "published",
      "accepted",
      "verified",
      "set_up",
    ]) {
      expect(resolveStatusTone(status)).toBe("ok");
    }
  });

  it("gives needs-attention statuses the warning tone", () => {
    for (const status of ["paused", "revision", "overdue", "stripe_pending"]) {
      expect(resolveStatusTone(status)).toBe("warning");
    }
  });

  it("gives terminal-negative statuses the danger tone", () => {
    for (const status of [
      "canceled",
      "cancelled",
      "rejected",
      "expired",
      "failed",
    ]) {
      expect(resolveStatusTone(status)).toBe("danger");
    }
  });

  it("is case-insensitive", () => {
    expect(resolveStatusTone("PAID")).toBe("ok");
    expect(resolveStatusTone("Overdue")).toBe("warning");
  });

  it("falls back to neutral for an unmapped status", () => {
    expect(resolveStatusTone("some_unmapped_status")).toBe("neutral");
  });

  it("resolves every status to one of the four tones", () => {
    const tones: StatusTone[] = ["danger", "warning", "ok", "neutral"];
    for (const status of EVERY_STATUS) {
      expect(tones).toContain(resolveStatusTone(status));
    }
  });
});

describe("resolveStatusVisual", () => {
  it("maps each tone to one badge variant and dot", () => {
    expect(resolveStatusVisual("active")).toEqual({
      tone: "neutral",
      variant: "neutral",
      dot: "bg-foreground",
    });
    expect(resolveStatusVisual("paid")).toEqual({
      tone: "ok",
      variant: "success",
      dot: "bg-success",
    });
    expect(resolveStatusVisual("overdue")).toEqual({
      tone: "warning",
      variant: "warning",
      dot: "bg-warning",
    });
    expect(resolveStatusVisual("cancelled")).toEqual({
      tone: "danger",
      variant: "danger",
      dot: "bg-destructive",
    });
  });

  it("never resolves to a blue info look", () => {
    for (const status of EVERY_STATUS) {
      const { variant, dot } = resolveStatusVisual(status);
      expect(variant).not.toContain("info");
      expect(dot).not.toContain("info");
      expect(badgeVariants({ variant })).not.toContain("info");
    }
  });
});
