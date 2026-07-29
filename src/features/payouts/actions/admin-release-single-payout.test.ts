import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/features/payouts/release-payout", () => ({
  releasePayout: vi.fn(),
}));

import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import type { ReleasePayoutResult } from "@/features/payouts/release-payout";
import { releasePayout } from "@/features/payouts/release-payout";
import { resolve } from "@/test/helpers";

function setResult(result: ReleasePayoutResult) {
  resolve(releasePayout, result);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("adminReleaseSinglePayoutAction", () => {
  it("rejects an empty payout id at the schema boundary", async () => {
    const result = await adminReleaseSinglePayoutAction({ payoutId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(releasePayout).not.toHaveBeenCalled();
  });

  it("delegates to releasePayout with the parsed id", async () => {
    setResult({
      kind: "released",
      payoutId: "po_1",
      transferId: "tr_1",
      amountCents: 5000,
    });

    await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

    expect(releasePayout).toHaveBeenCalledWith({ payoutId: "po_1" });
  });

  it("returns the transfer and amount for a released payout", async () => {
    setResult({
      kind: "released",
      payoutId: "po_1",
      transferId: "tr_1",
      amountCents: 5000,
    });

    const result = await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

    expect(result?.data).toEqual({
      payoutId: "po_1",
      transferId: "tr_1",
      amount: 5000,
    });
  });

  it("reports an already-released payout as a success with amount 0", async () => {
    setResult({
      kind: "already_released",
      payoutId: "po_1",
      transferId: "tr_1",
    });

    const result = await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

    expect(result?.data).toEqual({
      payoutId: "po_1",
      transferId: "tr_1",
      amount: 0,
    });
  });

  it.each([
    ["deferred", "Campaign invoice is not paid yet"],
    ["ineligible", "Creator has no connected Stripe account"],
    ["transfer_failed", "Stripe transfer failed: insufficient funds"],
  ] as const)("surfaces a %s outcome as an ActionError carrying the reason", async (kind, reason) => {
    setResult({ kind, payoutId: "po_1", reason });

    const result = await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

    expect(result?.serverError).toBe(reason);
    expect(result?.data).toBeUndefined();
  });

  it("surfaces an issuance_failed outcome as an ActionError despite the transfer succeeding", async () => {
    setResult({
      kind: "issuance_failed",
      payoutId: "po_1",
      transferId: "tr_1",
      reason: "Self-billed invoice could not be issued",
    });

    const result = await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

    expect(result?.serverError).toBe("Self-billed invoice could not be issued");
    expect(result?.data).toBeUndefined();
  });

  it("lets an unexpected releasePayout throw bubble out of the handler", async () => {
    vi.mocked(releasePayout).mockRejectedValue(new Error("stripe exploded"));

    await expect(
      adminReleaseSinglePayoutAction({ payoutId: "po_1" }),
    ).rejects.toThrow("stripe exploded");
  });
});
