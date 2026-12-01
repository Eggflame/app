import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");

vi.mock("@/features/payouts/release-payout", () => ({
  releasePayout: vi.fn(),
  hasTransfer: (result: { kind: string }) =>
    result.kind === "released" ||
    result.kind === "already_released" ||
    result.kind === "issuance_failed",
}));

vi.mock("@/features/payouts/db", () => ({
  getPayoutCampaign: vi.fn(),
}));

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { getPayoutCampaign } from "@/features/payouts/db";
import type { ReleasePayoutResult } from "@/features/payouts/release-payout";
import { releasePayout } from "@/features/payouts/release-payout";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

function setResult(result: ReleasePayoutResult) {
  resolve(releasePayout, result);
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(getPayoutCampaign, { id: "cmp_1" });
});

describe("adminReleaseSinglePayoutAction", () => {
  it("rejects an empty payout id at the schema boundary", async () => {
    const result = await adminReleaseSinglePayoutAction({ payoutId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(releasePayout).not.toHaveBeenCalled();
  });

  it.each([
    [
      "deferred",
      "The brand invoice must be paid before this payout can be released",
    ],
    [
      "ineligible",
      "This campaign is archived. Unarchive it to release payouts.",
    ],
  ] as const)(
    "shows the %s release reason and does not reconcile",
    async (kind, reason) => {
      setResult({ kind, payoutId: "po_1", reason });

      const result = await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

      expect(result?.serverError).toBe(reason);
      expect(reconcileCampaign).not.toHaveBeenCalled();
    },
  );

  it("delegates to releasePayout with the parsed id", async () => {
    setResult({
      kind: "released",
      payoutId: "po_1",
      transferId: "tr_1",
      amountCents: 5000,
    });

    await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

    expect(releasePayout).toHaveBeenCalledWith({
      payoutId: "po_1",
      allowUnpaidInvoice: false,
    });
  });

  it("passes the unpaid-invoice override only when the admin confirmed it", async () => {
    setResult({
      kind: "released",
      payoutId: "po_1",
      transferId: "tr_1",
      amountCents: 5000,
    });

    await adminReleaseSinglePayoutAction({
      payoutId: "po_1",
      allowUnpaidInvoice: true,
    });

    expect(releasePayout).toHaveBeenCalledWith({
      payoutId: "po_1",
      allowUnpaidInvoice: true,
    });
  });

  it("rejects an override that is not a boolean", async () => {
    const result = await adminReleaseSinglePayoutAction({
      payoutId: "po_1",
      allowUnpaidInvoice: "true" as never,
    });

    expect(result?.validationErrors).toBeDefined();
    expect(releasePayout).not.toHaveBeenCalled();
  });

  it("rejects a non-admin who asks for the override", async () => {
    setActor({ role: "user" });

    const result = await adminReleaseSinglePayoutAction({
      payoutId: "po_1",
      allowUnpaidInvoice: true,
    });

    expect(result?.serverError).toBe("Unauthorized");
    expect(releasePayout).not.toHaveBeenCalled();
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
  ] as const)(
    "surfaces a %s outcome as an ActionError carrying the reason",
    async (kind, reason) => {
      setResult({ kind, payoutId: "po_1", reason });

      const result = await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

      expect(result?.serverError).toBe(reason);
      expect(result?.data).toBeUndefined();
    },
  );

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

  it.each(["released", "already_released", "issuance_failed"] as const)(
    "reconciles the payout's campaign after a %s outcome",
    async (kind) => {
      setResult({
        kind,
        payoutId: "po_1",
        transferId: "tr_1",
        ...(kind === "already_released" ? {} : { amountCents: 5000 }),
        ...(kind === "issuance_failed"
          ? { reason: "Self-billed invoice could not be issued" }
          : {}),
      } as ReleasePayoutResult);

      await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

      expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
    },
  );

  it.each(["deferred", "ineligible", "transfer_failed"] as const)(
    "does not reconcile after a %s outcome",
    async (kind) => {
      setResult({ kind, payoutId: "po_1", reason: "nope" });

      await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

      expect(reconcileCampaign).not.toHaveBeenCalled();
    },
  );

  it("refuses to release a payout that is not found", async () => {
    resolve(getPayoutCampaign, null);

    const result = await adminReleaseSinglePayoutAction({ payoutId: "po_1" });

    expect(result?.serverError).toBe("Payout not found");
    expect(releasePayout).not.toHaveBeenCalled();
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });
});
