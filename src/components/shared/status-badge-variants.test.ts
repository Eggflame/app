import { describe, expect, it } from "vitest";
import { resolveStatusVisual } from "./status-badge-variants";

describe("resolveStatusVisual", () => {
  it("groups pre-state statuses under the secondary variant", () => {
    for (const status of [
      "draft",
      "awaiting_payment",
      "unverified",
      "void",
      "not_set_up",
    ]) {
      expect(resolveStatusVisual(status).variant).toBe("secondary");
    }
  });

  it("resolves both cancellation spellings to the destructive group", () => {
    expect(resolveStatusVisual("canceled").variant).toBe("destructive-filled");
    expect(resolveStatusVisual("cancelled").variant).toBe("destructive-filled");
  });

  it("gives archived the neutral outline look", () => {
    expect(resolveStatusVisual("archived")).toEqual({
      variant: "outline",
      dot: "bg-muted-foreground",
    });
  });

  it("groups the rest of the terminal-negative statuses with cancellation", () => {
    for (const status of ["rejected", "expired", "uncollectible"]) {
      expect(resolveStatusVisual(status).variant).toBe("destructive-filled");
    }
  });

  it("groups in-flight statuses under info", () => {
    for (const status of [
      "active",
      "open",
      "pending",
      "in_progress",
      "submitted",
      "invited",
      "incomplete",
      "onboarding",
    ]) {
      expect(resolveStatusVisual(status).variant).toBe("info");
    }
  });

  it("groups terminal-positive statuses under success", () => {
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
      expect(resolveStatusVisual(status).variant).toBe("success");
    }
  });

  it("groups needs-attention statuses under warning", () => {
    for (const status of ["paused", "revision", "overdue", "stripe_pending"]) {
      expect(resolveStatusVisual(status).variant).toBe("warning");
    }
  });

  it("is case-insensitive", () => {
    expect(resolveStatusVisual("ACTIVE").variant).toBe("info");
    expect(resolveStatusVisual("Completed").variant).toBe("success");
  });

  it("falls back to outline for an unmapped status", () => {
    expect(resolveStatusVisual("some_unmapped_status")).toEqual({
      variant: "outline",
      dot: "bg-muted-foreground",
    });
  });
});
