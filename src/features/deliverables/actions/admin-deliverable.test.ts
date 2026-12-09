import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/logger");
vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));
vi.mock("@/features/deliverables/db", () => ({
  approveDeliverable: vi.fn(),
  getDeliverableLegalityContext: vi.fn(),
  unapproveDeliverable: vi.fn(),
  updateDeliverableDescription: vi.fn(),
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
} from "@/features/deliverables/actions/admin-deliverable";
import {
  approveDeliverable,
  getDeliverableLegalityContext,
  updateDeliverableDescription,
} from "@/features/deliverables/db";
import { logger } from "@/lib/logger";
import { resolve } from "@/test/helpers";

const PENDING = {
  status: "pending" as const,
  campaignId: "cmp_1",
  campaignStatus: "active" as const,
  campaignArchivedAt: null,
  payoutTransferId: null,
  transferAttempted: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  resolve(getDeliverableLegalityContext, PENDING);
  resolve(approveDeliverable, 1);
  resolve(reconcileCampaign, undefined);
});

describe("adminApproveDeliverableAction on paths a database cannot reach", () => {
  it("returns the race error when the guarded flip changes no row", async () => {
    resolve(approveDeliverable, 0);

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result).toEqual({
      serverError:
        "Deliverable changed since it was loaded. Refresh and try again.",
    });
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("still succeeds when reconcile throws, and logs for the webhook retry", async () => {
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("stripe down"));

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result).toEqual({
      data: {
        deliverableId: "del_1",
        status: "approved",
        approvedAt: expect.any(Date),
        transferFired: false,
      },
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: "cmp_1", deliverableId: "del_1" }),
      "reconcileCampaign after deliverable approval threw; the invoice.paid webhook will retry",
    );
  });

  it("reports a fired transfer when reconcile throws after the transfer left", async () => {
    vi.mocked(reconcileCampaign).mockImplementation(async () => {
      resolve(getDeliverableLegalityContext, {
        ...PENDING,
        status: "approved",
        transferAttempted: true,
      });
      throw new Error("db down");
    });

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result.data?.transferFired).toBe(true);
  });

  it("reports a fired transfer when the re-read fails", async () => {
    vi.mocked(reconcileCampaign).mockImplementation(async () => {
      vi.mocked(getDeliverableLegalityContext).mockRejectedValue(
        new Error("down"),
      );
    });

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result.data?.transferFired).toBe(true);
  });
});

describe("adminEditDeliverableBriefAction on paths a database cannot reach", () => {
  it("reports not found when the deliverable is gone before the write", async () => {
    resolve(updateDeliverableDescription, 0);

    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "New brief",
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
  });
});
