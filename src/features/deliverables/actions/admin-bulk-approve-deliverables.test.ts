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
  db: {
    deliverable: { findUnique: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { adminBulkApproveDeliverablesAction } from "@/features/deliverables/actions/admin-bulk-approve-deliverables";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

type Row = {
  status: string;
  campaignId: string;
  campaignStatus: string;
};

const rows = new Map<string, Row | null>();
const flipCounts = new Map<string, number>();

function seed(id: string, overrides: Partial<Row> = {}) {
  rows.set(id, {
    status: overrides.status ?? "pending",
    campaignId: overrides.campaignId ?? "cmp_1",
    campaignStatus: overrides.campaignStatus ?? "active",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  rows.clear();
  flipCounts.clear();

  vi.mocked(db.deliverable.findUnique).mockImplementation((async (args: {
    where: { id: string };
  }) => {
    const row = rows.get(args.where.id);
    if (!row) return null;
    return {
      status: row.status,
      lineItem: {
        campaignId: row.campaignId,
        campaign: { status: row.campaignStatus },
        payouts: [],
      },
    };
  }) as never);

  vi.mocked(db.deliverable.updateMany).mockImplementation((async (args: {
    where: { id: string };
  }) => ({
    count: flipCounts.get(args.where.id) ?? 1,
  })) as never);

  vi.mocked(reconcileCampaign).mockResolvedValue(undefined as never);
});

describe("adminBulkApproveDeliverablesAction", () => {
  it("rejects an empty selection at the schema boundary", async () => {
    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: [],
    });

    expect(result?.validationErrors).toBeDefined();
    expect(result?.data).toBeUndefined();
    expect(db.deliverable.findUnique).not.toHaveBeenCalled();
  });

  it("rejects more than 200 ids", async () => {
    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: Array.from({ length: 201 }, (_, i) => `del_${i}`),
    });

    expect(result?.validationErrors).toBeDefined();
    expect(db.deliverable.findUnique).not.toHaveBeenCalled();
  });

  it("approves every pending deliverable and reports the totals", async () => {
    seed("del_1");
    seed("del_2");

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_1", "del_2"],
    });

    expect(result?.data).toEqual({ attempted: 2, succeeded: 2, failed: [] });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1", status: "pending" },
      data: { status: "approved" },
    });
  });

  it("dedupes repeated ids and counts attempted after the dedupe", async () => {
    seed("del_1");

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_1", "del_1", "del_1"],
    });

    expect(result?.data).toEqual({ attempted: 1, succeeded: 1, failed: [] });
    expect(db.deliverable.findUnique).toHaveBeenCalledOnce();
    expect(db.deliverable.updateMany).toHaveBeenCalledOnce();
  });

  it("aggregates per-row failures instead of aborting the batch", async () => {
    seed("del_ok");
    seed("del_inactive", { campaignStatus: "draft" });
    seed("del_race");
    flipCounts.set("del_race", 0);
    rows.set("del_missing", null);

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_ok", "del_missing", "del_inactive", "del_race"],
    });

    expect(result?.data).toEqual({
      attempted: 4,
      succeeded: 1,
      failed: [
        { deliverableId: "del_missing", reason: "Deliverable not found" },
        {
          deliverableId: "del_inactive",
          reason:
            "Deliverables can only be approved while the campaign is active.",
        },
        {
          deliverableId: "del_race",
          reason: "Deliverable changed since it was loaded",
        },
      ],
    });
  });

  it("counts an already-approved deliverable as a success without re-flipping it", async () => {
    seed("del_done", { status: "approved" });

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_done"],
    });

    expect(result?.data).toEqual({ attempted: 1, succeeded: 1, failed: [] });
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("captures an unexpected throw as a row failure and logs it", async () => {
    seed("del_ok");
    vi.mocked(db.deliverable.findUnique).mockImplementationOnce((() => {
      throw new Error("mongo unreachable");
    }) as never);

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_boom", "del_ok"],
    });

    expect(result?.data).toEqual({
      attempted: 2,
      succeeded: 1,
      failed: [{ deliverableId: "del_boom", reason: "mongo unreachable" }],
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ deliverableId: "del_boom" }),
      expect.stringContaining("threw unexpectedly"),
    );
  });

  it("reconciles once per distinct campaign, not once per deliverable", async () => {
    seed("del_a", { campaignId: "cmp_1" });
    seed("del_b", { campaignId: "cmp_1" });
    seed("del_c", { campaignId: "cmp_2" });

    await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_a", "del_b", "del_c"],
    });

    expect(reconcileCampaign).toHaveBeenCalledTimes(2);
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_1");
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_2");
  });

  it("does not reconcile a campaign whose only rows failed", async () => {
    seed("del_race", { campaignId: "cmp_9" });
    flipCounts.set("del_race", 0);

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_race"],
    });

    expect(result?.data?.succeeded).toBe(0);
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("keeps the batch successful when reconcileCampaign throws", async () => {
    seed("del_1", { campaignId: "cmp_7" });
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("stripe down"));

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_1"],
    });

    expect(result?.data).toEqual({ attempted: 1, succeeded: 1, failed: [] });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: "cmp_7" }),
      expect.stringContaining("webhook will retry"),
    );
  });

  it("reconciles only after every row has been processed", async () => {
    seed("del_a");
    seed("del_b");

    await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_a", "del_b"],
    });

    const lastFlip = vi.mocked(db.deliverable.updateMany).mock
      .invocationCallOrder[1];
    const firstReconcile =
      vi.mocked(reconcileCampaign).mock.invocationCallOrder[0];
    expect(lastFlip).toBeLessThan(firstReconcile);
  });
});
