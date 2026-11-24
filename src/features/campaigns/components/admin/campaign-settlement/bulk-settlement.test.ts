import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  }),
}));

import { toast } from "sonner";
import {
  approveDeliverablesConfirm,
  approveDeliverableToasts,
  releasePayoutsConfirm,
  releasePayoutToasts,
} from "./bulk-settlement";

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

describe("approveDeliverableToasts", () => {
  it("warns with the failure count on a partial failure", () => {
    approveDeliverableToasts.onSuccess({
      data: {
        attempted: 3,
        succeeded: 2,
        failed: [{ reason: "Not approved yet" }],
      },
    });
    expect(toast.warning).toHaveBeenCalledWith("Approved 2 of 3 · 1 failed", {
      description: "Not approved yet",
    });
  });

  it("pluralizes the success toast for more than one deliverable", () => {
    approveDeliverableToasts.onSuccess({
      data: { attempted: 2, succeeded: 2, failed: [] },
    });
    expect(toast.success).toHaveBeenCalledWith("Approved 2 deliverables");
  });

  it("uses the singular noun for a single successful deliverable", () => {
    approveDeliverableToasts.onSuccess({
      data: { attempted: 1, succeeded: 1, failed: [] },
    });
    expect(toast.success).toHaveBeenCalledWith("Approved 1 deliverable");
  });

  it("does nothing when there is no data", () => {
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.warning).mockClear();
    approveDeliverableToasts.onSuccess({ data: undefined });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("shows the server error message when present", () => {
    approveDeliverableToasts.onError({
      error: { serverError: "Something broke" },
    });
    expect(toast.error).toHaveBeenCalledWith("Something broke");
  });

  it("falls back to the default message when there is no server error", () => {
    approveDeliverableToasts.onError({ error: {} });
    expect(toast.error).toHaveBeenCalledWith("Failed to approve deliverables");
  });
});

describe("releasePayoutToasts", () => {
  it("names each refused creator and the reason", () => {
    releasePayoutToasts.onSuccess({
      data: {
        attempted: 2,
        succeeded: 0,
        failed: [
          { creatorName: "Creator One", reason: "This campaign is archived" },
          {
            creatorName: "Creator Two",
            reason: "The brand invoice must be paid",
          },
        ],
      },
    });
    expect(toast.warning).toHaveBeenCalledWith("Released 0 of 2 · 2 failed", {
      description:
        "Creator One: This campaign is archived; Creator Two: The brand invoice must be paid",
    });
  });
});
