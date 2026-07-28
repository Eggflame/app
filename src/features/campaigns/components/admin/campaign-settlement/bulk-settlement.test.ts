import { describe, expect, it, vi } from "vitest";
import {
  approveDeliverablesConfirm,
  releasePayoutsConfirm,
} from "./bulk-settlement";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  }),
}));

describe("approveDeliverablesConfirm", () => {
  it("uses the singular noun for one deliverable", () => {
    expect(approveDeliverablesConfirm(1, false)).toEqual({
      title: "Approve 1 deliverable?",
      description: "You can undo each until its payout transfer fires.",
      confirmLabel: "Approve 1",
    });
  });

  it("uses the plural noun for more than one deliverable", () => {
    expect(approveDeliverablesConfirm(3, false)).toEqual({
      title: "Approve 3 deliverables?",
      description: "You can undo each until its payout transfer fires.",
      confirmLabel: "Approve 3",
    });
  });

  it("pluralizes zero", () => {
    expect(approveDeliverablesConfirm(0, false).title).toBe(
      "Approve 0 deliverables?",
    );
  });

  it("warns that transfers cannot be undone when autoRelease is set", () => {
    expect(approveDeliverablesConfirm(2, true)).toEqual({
      title: "Approve 2 deliverables?",
      description:
        "Creators on auto-payout are released immediately, and a fired transfer can't be undone.",
      confirmLabel: "Approve 2",
    });
  });
});

describe("releasePayoutsConfirm", () => {
  it("uses the singular noun for one payout", () => {
    expect(releasePayoutsConfirm(1, "€100.00", ["Creator One"])).toEqual({
      title: "Release 1 payout?",
      description:
        "This transfers €100.00 to Creator One via Stripe. This action cannot be undone.",
      confirmLabel: "Release now",
    });
  });

  it("uses the plural noun and comma-joins creator names", () => {
    expect(
      releasePayoutsConfirm(2, "€250.00", ["Creator One", "Creator Two"]),
    ).toEqual({
      title: "Release 2 payouts?",
      description:
        "This transfers €250.00 to Creator One, Creator Two via Stripe. This action cannot be undone.",
      confirmLabel: "Release now",
    });
  });

  it("pluralizes zero and leaves a dangling 'to' with no creator names", () => {
    expect(releasePayoutsConfirm(0, "€0.00", [])).toEqual({
      title: "Release 0 payouts?",
      description:
        "This transfers €0.00 to  via Stripe. This action cannot be undone.",
      confirmLabel: "Release now",
    });
  });

  it("keeps the confirm label constant regardless of count", () => {
    expect(releasePayoutsConfirm(1, "€1.00", ["A"]).confirmLabel).toBe(
      releasePayoutsConfirm(9, "€9.00", ["A"]).confirmLabel,
    );
  });
});
