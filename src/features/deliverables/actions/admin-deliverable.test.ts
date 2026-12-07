import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");

vi.mock("@/features/campaigns/reconcile", () => ({
  reconcileCampaign: vi.fn(),
}));

vi.mock("@/lib/logger");

import { reconcileCampaign } from "@/features/campaigns/reconcile";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions/admin-deliverable";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

const RACE_MESSAGE =
  "Deliverable changed since it was loaded. Refresh and try again.";
const LOCKED_MESSAGE =
  "This campaign is cancelled or archived. Only the internal notes can be edited.";
const LOCKED_CAMPAIGNS = [
  ["cancelled", { campaignStatus: "cancelled" }],
  ["archived", { campaignArchivedAt: new Date("2026-03-01T00:00:00.000Z") }],
] as const;

function setDeliverable(
  overrides: {
    status?: string;
    campaignId?: string;
    campaignStatus?: string;
    campaignArchivedAt?: Date | null;
    payoutTransferIds?: (string | null)[];
    transferAttemptedAt?: Date;
  } = {},
) {
  resolve(db.deliverable.findUnique, {
    status: overrides.status ?? "pending",
    lineItem: {
      campaignId: overrides.campaignId ?? "cmp_1",
      campaign: {
        status: overrides.campaignStatus ?? "active",
        archivedAt: overrides.campaignArchivedAt ?? null,
      },
      payouts: (overrides.payoutTransferIds ?? [null]).map(
        (stripeTransferId) => ({
          stripeTransferId,
          transferAttemptedAt: overrides.transferAttemptedAt ?? null,
        }),
      ),
    },
  });
}

function setMissingDeliverable() {
  resolve(db.deliverable.findUnique, null);
}

function setUpdateCount(count: number) {
  resolve(db.deliverable.updateMany, { count });
}

beforeEach(() => {
  vi.clearAllMocks();
  setDeliverable();
  setUpdateCount(1);
  resolve(db.payout.findFirst, null);
  resolve(reconcileCampaign, undefined);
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

  it.each(["draft", "completed", "cancelled"])(
    "refuses to approve while the campaign is %s",
    async (campaignStatus) => {
      setDeliverable({ campaignStatus });

      const result = await adminApproveDeliverableAction({
        deliverableId: "del_1",
      });

      expect(result?.serverError).toBe(
        "Deliverables can only be approved while the campaign is active.",
      );
      expect(db.deliverable.updateMany).not.toHaveBeenCalled();
      expect(reconcileCampaign).not.toHaveBeenCalled();
    },
  );

  it("refuses to approve on an archived campaign that is still active", async () => {
    setDeliverable({
      campaignArchivedAt: new Date("2026-03-01T00:00:00.000Z"),
    });

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.serverError).toBe(LOCKED_MESSAGE);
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
      approvedAt: expect.any(Date),
      transferFired: false,
    });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1", status: "pending" },
      data: { status: "approved", approvedAt: expect.any(Date) },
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
      approvedAt: expect.any(Date),
      transferFired: false,
    });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: "cmp_1", deliverableId: "del_1" }),
      expect.stringContaining("webhook will retry"),
    );
  });
});

describe("approve reports whether a transfer fired", () => {
  it.each([
    ["releases the payout", async () => {}],
    [
      "throws after the transfer left",
      async () => Promise.reject(new Error("db down")),
    ],
  ])("is true when reconcile %s", async (_, outcome) => {
    vi.mocked(reconcileCampaign).mockImplementation(() => {
      setDeliverable({ status: "approved", transferAttemptedAt: new Date() });
      return outcome();
    });

    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });

    expect(result?.data?.transferFired).toBe(true);
  });
});

it("approve succeeds and reports a transfer when the re-read fails", async () => {
  vi.mocked(reconcileCampaign).mockImplementation(async () => {
    vi.mocked(db.deliverable.findUnique).mockRejectedValue(new Error("down"));
  });

  const result = await adminApproveDeliverableAction({
    deliverableId: "del_1",
  });

  expect(result?.data?.transferFired).toBe(true);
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
    resolve(db.payout.findFirst, { id: "po_1" });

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
      where: {
        id: "del_1",
        status: "approved",
        OR: [
          { releaseClaimedAt: null },
          { releaseClaimedAt: { isSet: false } },
        ],
      },
      data: { status: "pending", approvedAt: null },
    });
    expect(reconcileCampaign).not.toHaveBeenCalled();
  });

  it.each(LOCKED_CAMPAIGNS)(
    "refuses to un-approve on a %s campaign",
    async (_state, campaign) => {
      setDeliverable({ status: "approved", ...campaign });

      const result = await adminUnapproveDeliverableAction({
        deliverableId: "del_1",
      });

      expect(result?.serverError).toBe(LOCKED_MESSAGE);
      expect(db.deliverable.updateMany).not.toHaveBeenCalled();
    },
  );
});

describe("adminEditDeliverableBriefAction", () => {
  it("rejects an unknown deliverable", async () => {
    setUpdateCount(0);

    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_missing",
      description: "New brief",
    });

    expect(result?.serverError).toBe("Deliverable not found");
  });

  it("edits the brief of an approved deliverable", async () => {
    setDeliverable({ status: "approved" });

    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "New brief",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      description: "New brief",
    });
  });

  it("writes the new description", async () => {
    const result = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "One TikTok, 30s",
    });

    expect(result?.data).toEqual({
      deliverableId: "del_1",
      description: "One TikTok, 30s",
    });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1" },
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
      where: { id: "del_1" },
      data: { description: "" },
    });
  });

  it.each(LOCKED_CAMPAIGNS)(
    "refuses to edit the brief on a %s campaign",
    async (_state, campaign) => {
      setDeliverable(campaign);

      const result = await adminEditDeliverableBriefAction({
        deliverableId: "del_1",
        description: "New brief",
      });

      expect(result?.serverError).toBe(LOCKED_MESSAGE);
      expect(db.deliverable.updateMany).not.toHaveBeenCalled();
    },
  );

  it("sets, changes, and clears the deadline with the brief", async () => {
    const setResult = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "One YouTube video",
      deadline: "2026-11-25",
    });
    expect(setResult?.data).toEqual({
      deliverableId: "del_1",
      description: "One YouTube video",
      deadline: "2026-11-25",
    });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: {
        description: "One YouTube video",
        deadline: new Date("2026-11-25T00:00:00.000Z"),
      },
    });

    const clearResult = await adminEditDeliverableBriefAction({
      deliverableId: "del_1",
      description: "One YouTube video",
      deadline: null,
    });
    expect(clearResult?.data).toEqual({
      deliverableId: "del_1",
      description: "One YouTube video",
      deadline: null,
    });
    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "del_1" },
      data: {
        description: "One YouTube video",
        deadline: null,
      },
    });
  });
});

describe("Approve then Undo", () => {
  async function approve() {
    const result = await adminApproveDeliverableAction({
      deliverableId: "del_1",
    });
    const approvedAt = result?.data?.approvedAt as Date;
    setDeliverable({ status: "approved" });
    return approvedAt;
  }

  it("returns the deliverable to pending, matching only that approval", async () => {
    const approvedAt = await approve();

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
      approvedAt,
    });

    expect(result?.data?.status).toBe("pending");
    expect(db.deliverable.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "del_1", status: "pending" },
      data: { status: "approved", approvedAt },
    });
    expect(db.deliverable.updateMany).toHaveBeenLastCalledWith({
      where: {
        id: "del_1",
        status: "approved",
        approvedAt,
        OR: [
          { releaseClaimedAt: null },
          { releaseClaimedAt: { isSet: false } },
        ],
      },
      data: { status: "pending", approvedAt: null },
    });
  });

  it("refuses once the payout is released", async () => {
    const approvedAt = await approve();
    setDeliverable({ status: "approved", payoutTransferIds: ["tr_1"] });

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
      approvedAt,
    });

    expect(result?.serverError).toContain("already been released");
    expect(db.deliverable.updateMany).toHaveBeenCalledTimes(1);
  });

  it("Undo is refused once a transfer was attempted, even before it is recorded", async () => {
    const approvedAt = await approve();
    setDeliverable({ status: "approved", transferAttemptedAt: new Date() });

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
      approvedAt,
    });

    expect(result?.serverError).toContain("transfer for this payout");
    expect(db.deliverable.updateMany).toHaveBeenCalledTimes(1);
  });

  it("refuses when a newer approval replaced the one being undone", async () => {
    const approvedAt = await approve();
    setUpdateCount(0);

    const result = await adminUnapproveDeliverableAction({
      deliverableId: "del_1",
      approvedAt,
    });

    expect(result?.serverError).toBe(RACE_MESSAGE);
  });
});
