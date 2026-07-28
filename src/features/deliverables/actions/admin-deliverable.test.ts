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
    payout: { findFirst: vi.fn() },
  },
}));

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions/admin-deliverable";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";

const RACE_MESSAGE =
  "Deliverable changed since it was loaded. Refresh and try again.";

function setDeliverable(
  overrides: {
    status?: string;
    campaignId?: string;
    campaignStatus?: string;
    payoutTransferIds?: (string | null)[];
  } = {},
) {
  vi.mocked(db.deliverable.findUnique).mockResolvedValue({
    status: overrides.status ?? "pending",
    lineItem: {
      campaignId: overrides.campaignId ?? "cmp_1",
      campaign: { status: overrides.campaignStatus ?? "active" },
      payouts: (overrides.payoutTransferIds ?? [null]).map(
        (stripeTransferId) => ({ stripeTransferId }),
      ),
    },
  } as never);
}

function setMissingDeliverable() {
  vi.mocked(db.deliverable.findUnique).mockResolvedValue(null);
}

function setUpdateCount(count: number) {
  vi.mocked(db.deliverable.updateMany).mockResolvedValue({ count } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  setDeliverable();
  setUpdateCount(1);
  vi.mocked(db.payout.findFirst).mockResolvedValue(null);
  vi.mocked(reconcileCampaign).mockResolvedValue(undefined as never);
});

describe("adminApproveDeliverableAction", () => {
  it("rejects an unknown deliverable before touching the flip", async () => {
    setMissingDeliverable();

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_missing",
    });

    expect(result?.serverError).toBe("Deliverable not found");
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("rejects a deliverable that is already approved", async () => {
    setDeliverable({ status: "approved" });

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe("Deliverable is already approved");
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    "draft",
    "completed",
    "cancelled",
  ])("refuses to approve while the campaign is %s", async (campaignStatus) => {
    setDeliverable({ campaignStatus });

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(
      "Deliverables can only be approved while the campaign is active.",
    );
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("returns the race error when the guarded flip updates zero rows", async () => {
    setUpdateCount(0);

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(RACE_MESSAGE);
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it("flips pending -> approved with a compare-and-set and reconciles the campaign", async () => {
    setDeliverable({ campaignId: "cmp_42" });

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      status: "approved",
    });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1", status: "pending" },
      data: { status: "approved" },
    });
    expect(reconcileCampaign).toHaveBeenCalledWith("cmp_42");
  });

  it("still succeeds when reconcileCampaign throws, logging for the webhook retry", async () => {
    vi.mocked(reconcileCampaign).mockRejectedValue(new Error("stripe down"));

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      status: "approved",
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: "cmp_1", deliverableId: "del_1" }),
      expect.stringContaining("webhook will retry"),
    );
  });

  it("rejects an empty deliverable id at the schema boundary", async () => {
    const result = await adminApproveDeliverableAction({ deliverableId: "" });

    expect(result?.validationErrors).toBeDefined();
    expect(db.deliverable.findUnique).not.toHaveBeenCalled();
  });
});

describe("adminUnapproveDeliverableAction", () => {
  it("rejects an unknown deliverable", async () => {
    setMissingDeliverable();

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_missing",
    });

    expect(result?.serverError).toBe("Deliverable not found");
  });

  it("refuses to un-approve a deliverable that is still pending", async () => {
    setDeliverable({ status: "pending" });

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(
      "Only approved deliverables can be un-approved.",
    );
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
  });

  it("freezes once a payout transfer has fired", async () => {
    setDeliverable({
      status: "approved",
      payoutTransferIds: [null, "tr_123"],
    });

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(
      "This payout has already been released; the deliverable can no longer be un-approved.",
    );
    expect(db.payout.findFirst).not.toHaveBeenCalled();
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
  });

  it("returns the race error when the db re-check finds a released payout", async () => {
    setDeliverable({ status: "approved" });
    vi.mocked(db.payout.findFirst).mockResolvedValue({ id: "po_1" } as never);

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(RACE_MESSAGE);
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
  });

  it("returns the race error when the guarded flip updates zero rows", async () => {
    setDeliverable({ status: "approved" });
    setUpdateCount(0);

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(RACE_MESSAGE);
  });

  it("flips approved -> pending with a compare-and-set", async () => {
    setDeliverable({ status: "approved" });

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.data).toEqual({ deliverableId: "del_1", status: "pending" });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1", status: "approved" },
      data: { status: "pending" },
    });
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });
});

describe("adminEditDeliverableBriefAction", () => {
  it("rejects an unknown deliverable", async () => {
    setMissingDeliverable();

    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_missing",
      description: "New brief",
    });

    expect(result?.serverError).toBe("Deliverable not found");
  });

  it("refuses to edit the brief of an approved deliverable", async () => {
    setDeliverable({ status: "approved" });

    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "New brief",
    });

    expect(result?.serverError).toBe(
      "An approved deliverable's brief can no longer be edited.",
    );
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
  });

  it("returns the race error when the guarded update touches zero rows", async () => {
    setUpdateCount(0);

    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "New brief",
    });

    expect(result?.serverError).toBe(RACE_MESSAGE);
  });

  it("writes the new description guarded on the pending status", async () => {
    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "One TikTok, 30s",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      description: "One TikTok, 30s",
    });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1", status: "pending" },
      data: { description: "One TikTok, 30s" },
    });
  });

  it("accepts an empty description (the schema sets no minimum length)", async () => {
    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "",
    });

    expect(result?.data).toEqual({ deliverableId: "del_1", description: "" });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1", status: "pending" },
      data: { description: "" },
    });
  });
});
