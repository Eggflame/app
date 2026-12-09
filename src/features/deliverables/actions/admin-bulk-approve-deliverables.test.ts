import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));
vi.mock("@/features/deliverables/db", () => ({
  approveDeliverable: vi.fn(),
  getDeliverableLegalityContext: vi.fn(),
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import { adminBulkApproveDeliverablesAction } from "@/features/deliverables/actions/admin-bulk-approve-deliverables";
import {
  approveDeliverable,
  getDeliverableLegalityContext,
} from "@/features/deliverables/db";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDeliverableLegalityContext).mockImplementation(
    async (deliverableId) => ({
      status: "pending",
      campaignId: deliverableId === "del_b" ? "cmp_b" : "cmp_a",
      campaignStatus: "active",
      campaignArchivedAt: null,
      payoutTransferId: null,
      transferAttempted: false,
    }),
  );
  resolve(approveDeliverable, 1);
  resolve(reconcileCampaign, undefined);
});

describe("adminBulkApproveDeliverablesAction on paths a database cannot reach", () => {
  it("fails a row whose guarded flip changes nothing and skips its campaign", async () => {
    vi.mocked(approveDeliverable).mockImplementation(async (deliverableId) =>
      deliverableId === "del_b" ? 0 : 1,
    );

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_a", "del_b"],
    });

    expect(result).toEqual({
      data: {
        attempted: 2,
        succeeded: 1,
        failed: [
          {
            deliverableId: "del_b",
            reason: "Deliverable changed since it was loaded",
          },
        ],
      },
    });
    expect(reconcileCampaign).toHaveBeenCalledTimes(1);
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_a");
  });

  it("names a thrown value that is not an Error as an unexpected failure", async () => {
    vi.mocked(getDeliverableLegalityContext).mockRejectedValueOnce("boom");

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_a"],
    });

    expect(result.data?.failed).toEqual([
      { deliverableId: "del_a", reason: "Unexpected failure" },
    ]);
  });

  it("keeps the batch successful when reconcile throws, and logs for the webhook retry", async () => {
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("stripe down"));

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["del_a", "del_b"],
    });

    expect(result).toEqual({
      data: { attempted: 2, succeeded: 2, failed: [] },
    });
    expect(reconcileCampaign).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: "cmp_b" }),
      "reconcileCampaign after bulk approval threw; the invoice.paid webhook will retry",
    );
  });
});
