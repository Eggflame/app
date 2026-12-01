import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

vi.mock("@/features/payouts/release-payout", () => ({
  releasePayout: vi.fn(),
  hasTransfer: (result: { kind: string }) =>
    result.kind === "released" ||
    result.kind === "already_released" ||
    result.kind === "issuance_failed",
}));

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

vi.mock("@/lib/logger");

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import type { ReleasePayoutResult } from "@/features/payouts/release-payout";
import { releasePayout } from "@/features/payouts/release-payout";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { setActor } from "@/test/actor";
import { resolve } from "@/test/helpers";

function setLabels(
  entries: Record<string, string | null>,
  campaignIds: Record<string, string> = {},
) {
  resolve(
    db.payout.findMany,
    Object.entries(entries).map(([id, name]) => ({
      id,
      campaignId: campaignIds[id] ?? "cmp_1",
      lineItem: name === null ? null : { creator: { organization: { name } } },
    })),
  );
}

function setResults(byId: Record<string, ReleasePayoutResult | Error>) {
  vi.mocked(releasePayout).mockImplementation(async ({ payoutId }) => {
    const outcome = byId[payoutId];
    if (outcome instanceof Error) throw outcome;
    if (!outcome) {
      return { kind: "released", payoutId, transferId: "tr_x", amountCents: 1 };
    }
    return outcome;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setLabels({});
  setResults({});
});

describe("adminBulkReleasePayoutsAction", () => {
  it("rejects an empty selection at the schema boundary", async () => {
    const result = await adminBulkReleasePayoutsAction({ payoutIds: [] });

    expect(result?.validationErrors).toBeDefined();
    expect(releasePayout).not.toHaveBeenCalled();
  });

  it("rejects more than 200 ids", async () => {
    const result = await adminBulkReleasePayoutsAction({
      payoutIds: Array.from({ length: 201 }, (_, i) => `po_${i}`),
    });

    expect(result?.validationErrors).toBeDefined();
    expect(releasePayout).not.toHaveBeenCalled();
  });

  it("dedupes ids before loading labels and releasing", async () => {
    setLabels({ po_1: "Acme" });

    const result = await adminBulkReleasePayoutsAction({
      payoutIds: ["po_1", "po_1", "po_1"],
    });

    expect(db.payout.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["po_1"] } } }),
    );
    expect(releasePayout).toHaveBeenCalledOnce();
    expect(result?.data).toEqual({ attempted: 1, succeeded: 1, failed: [] });
  });

  it("releases each payout sequentially in input order", async () => {
    setLabels({ po_1: "Acme", po_2: "Globex" });

    await adminBulkReleasePayoutsAction({ payoutIds: ["po_1", "po_2"] });

    expect(vi.mocked(releasePayout).mock.calls).toEqual([
      [{ payoutId: "po_1" }],
      [{ payoutId: "po_2" }],
    ]);
    const [first, second] = vi.mocked(releasePayout).mock.invocationCallOrder;
    expect(first).toBeLessThan(second);
  });

  it.each([
    ["released", { kind: "released", transferId: "tr_1", amountCents: 5000 }],
    ["already_released", { kind: "already_released", transferId: "tr_1" }],
  ])("counts %s as a success", async (_label, partial) => {
    setLabels({ po_1: "Acme" });
    setResults({
      po_1: { payoutId: "po_1", ...partial } as ReleasePayoutResult,
    });

    const result = await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(result?.data).toEqual({ attempted: 1, succeeded: 1, failed: [] });
  });

  it.each(["deferred", "ineligible", "transfer_failed"] as const)(
    "records a %s outcome as a failure with its reason",
    async (kind) => {
      setLabels({ po_1: "Acme Media" });
      setResults({
        po_1: { kind, payoutId: "po_1", reason: `nope: ${kind}` },
      });

      const result = await adminBulkReleasePayoutsAction({
        payoutIds: ["po_1"],
      });

      expect(result?.data).toEqual({
        attempted: 1,
        succeeded: 0,
        failed: [
          {
            payoutId: "po_1",
            creatorName: "Acme Media",
            reason: `nope: ${kind}`,
          },
        ],
      });
    },
  );

  it("records an issuance_failed outcome as a failure even though the transfer fired", async () => {
    setLabels({ po_1: "Acme Media" });
    setResults({
      po_1: {
        kind: "issuance_failed",
        payoutId: "po_1",
        transferId: "tr_1",
        reason: "Self-billed invoice could not be issued",
      },
    });

    const result = await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(result?.data).toEqual({
      attempted: 1,
      succeeded: 0,
      failed: [
        {
          payoutId: "po_1",
          creatorName: "Acme Media",
          reason: "Self-billed invoice could not be issued",
        },
      ],
    });
  });

  it("aggregates mixed outcomes across the batch", async () => {
    setLabels({ po_ok: "Acme", po_bad: "Globex", po_boom: "Initech" });
    setResults({
      po_ok: {
        kind: "released",
        payoutId: "po_ok",
        transferId: "tr_1",
        amountCents: 5000,
      },
      po_bad: {
        kind: "ineligible",
        payoutId: "po_bad",
        reason: "Creator has no Stripe account",
      },
      po_boom: new Error("stripe exploded"),
    });

    const result = await adminBulkReleasePayoutsAction({
      payoutIds: ["po_ok", "po_bad", "po_boom"],
    });

    expect(result?.data).toEqual({
      attempted: 3,
      succeeded: 1,
      failed: [
        {
          payoutId: "po_bad",
          creatorName: "Globex",
          reason: "Creator has no Stripe account",
        },
        {
          payoutId: "po_boom",
          creatorName: "Initech",
          reason: "stripe exploded",
        },
      ],
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: "po_boom" }),
      expect.stringContaining("threw unexpectedly"),
    );
  });

  it("reports the release refusal for a locked campaign or unpaid invoice, and releases the rest", async () => {
    setLabels(
      { po_ok: "Acme", po_locked: "Globex", po_unpaid: "Initech" },
      { po_ok: "cmp_1", po_locked: "cmp_archived", po_unpaid: "cmp_open" },
    );
    setResults({
      po_locked: {
        kind: "ineligible",
        payoutId: "po_locked",
        reason: "This campaign is archived. Unarchive it to release payouts.",
      },
      po_unpaid: {
        kind: "deferred",
        payoutId: "po_unpaid",
        reason:
          "The brand invoice must be paid before this payout can be released",
      },
    });

    const result = await adminBulkReleasePayoutsAction({
      payoutIds: ["po_ok", "po_locked", "po_unpaid"],
    });

    expect(result?.data).toEqual({
      attempted: 3,
      succeeded: 1,
      failed: [
        {
          payoutId: "po_locked",
          creatorName: "Globex",
          reason: "This campaign is archived. Unarchive it to release payouts.",
        },
        {
          payoutId: "po_unpaid",
          creatorName: "Initech",
          reason:
            "The brand invoice must be paid before this payout can be released",
        },
      ],
    });
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
    expect(reconcileCampaign).not.toHaveBeenCalledWith("cmp_archived");
    expect(reconcileCampaign).not.toHaveBeenCalledWith("cmp_open");
  });

  it("never passes the unpaid-invoice override, even when the request carries one", async () => {
    setLabels({ po_1: "Acme", po_2: "Globex" });

    await adminBulkReleasePayoutsAction({
      payoutIds: ["po_1", "po_2"],
      allowUnpaidInvoice: true,
    } as never);

    expect(vi.mocked(releasePayout).mock.calls).toEqual([
      [{ payoutId: "po_1" }],
      [{ payoutId: "po_2" }],
    ]);
  });

  it("falls back to 'Unknown creator' when the label lookup misses", async () => {
    setLabels({ po_other: "Acme" });
    setResults({
      po_1: { kind: "deferred", payoutId: "po_1", reason: "Invoice unpaid" },
    });

    const result = await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(result?.data?.failed[0]?.creatorName).toBe("Unknown creator");
  });

  it("falls back to 'Unknown creator' when the payout has no line item", async () => {
    setLabels({ po_1: null });
    setResults({
      po_1: { kind: "deferred", payoutId: "po_1", reason: "Invoice unpaid" },
    });

    const result = await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(result?.data?.failed[0]?.creatorName).toBe("Unknown creator");
  });

  it("logs the batch summary", async () => {
    setLabels({ po_1: "Acme" });

    await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(logger.info).toHaveBeenCalledWith(
      { attempted: 1, succeeded: 1, failed: 0 },
      "Bulk release complete",
    );
  });

  it("rejects non-admin actors", async () => {
    setActor({ role: "user" });

    const result = await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(result).toEqual({ serverError: "Unauthorized" });
    expect(releasePayout).not.toHaveBeenCalled();
  });

  it("reconciles each distinct campaign touched by a released payout", async () => {
    setLabels(
      { po_1: "Acme", po_2: "Globex" },
      { po_1: "cmp_1", po_2: "cmp_2" },
    );

    await adminBulkReleasePayoutsAction({ payoutIds: ["po_1", "po_2"] });

    expect(reconcileCampaign).toHaveBeenCalledTimes(2);
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_2");
  });

  it("reconciles a campaign only once even when several of its payouts release", async () => {
    setLabels({ po_1: "Acme", po_2: "Acme" }, { po_1: "cmp_1", po_2: "cmp_1" });

    await adminBulkReleasePayoutsAction({ payoutIds: ["po_1", "po_2"] });

    expect(reconcileCampaign).toHaveBeenCalledOnce();
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("reconciles after an issuance_failed outcome since the transfer still fired", async () => {
    setLabels({ po_1: "Acme" });
    setResults({
      po_1: {
        kind: "issuance_failed",
        payoutId: "po_1",
        transferId: "tr_1",
        reason: "Self-billed invoice could not be issued",
      },
    });

    await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
  });

  it("does not reconcile when every release fails without a transfer", async () => {
    setLabels({ po_1: "Acme" });
    setResults({
      po_1: { kind: "deferred", payoutId: "po_1", reason: "Invoice unpaid" },
    });

    await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

    expect(reconcileCampaign).not.toHaveBeenCalled();
  });
});
