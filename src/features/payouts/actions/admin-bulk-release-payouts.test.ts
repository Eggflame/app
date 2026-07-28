import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/prisma", () => ({
  db: { payout: { findMany: vi.fn() } },
}));

vi.mock("@/features/payouts/release-payout", () => ({
  releasePayout: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import type { ReleasePayoutResult } from "@/features/payouts/release-payout";
import { releasePayout } from "@/features/payouts/release-payout";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

function setLabels(entries: Record<string, string | null>) {
  vi.mocked(db.payout.findMany).mockResolvedValue(
    Object.entries(entries).map(([id, name]) => ({
      id,
      lineItem: name === null ? null : { creator: { organization: { name } } },
    })) as never,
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

  it.each([
    "deferred",
    "ineligible",
    "transfer_failed",
  ] as const)("records a %s outcome as a failure with its reason", async (kind) => {
    setLabels({ po_1: "Acme Media" });
    setResults({
      po_1: { kind, payoutId: "po_1", reason: `nope: ${kind}` },
    });

    const result = await adminBulkReleasePayoutsAction({ payoutIds: ["po_1"] });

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
  });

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
});
