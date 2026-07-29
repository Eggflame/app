import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import {
  approveDeliverable,
  ensureDeliverablesForCampaign,
  getDeliverableLegalityContext,
  unapproveDeliverable,
  updateDeliverableDescription,
} from "@/features/deliverables/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

type TaggedOp = { op: string; args: Record<string, unknown> };

const batchOps = (): TaggedOp[] =>
  vi.mocked(db.$transaction).mock.calls[0][0] as unknown as TaggedOp[];

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.campaignLineItem.findMany, []);
  vi.mocked(db.deliverable.create).mockImplementation(((
    args: Record<string, unknown>,
  ) => ({ op: "deliverable.create", args })) as never);
  resolve(db.deliverable.updateMany, { count: 1 });
  resolve(db.deliverable.findUnique, null);
  resolve(db.payout.findFirst, null);
  resolve(db.$transaction, []);
});

describe("ensureDeliverablesForCampaign", () => {
  it("selects only line items whose deliverable relation is null", async () => {
    await ensureDeliverablesForCampaign("cmp_1");

    expect(db.campaignLineItem.findMany).toHaveBeenCalledWith({
      where: { campaignId: "cmp_1", deliverable: { is: null } },
      select: { id: true, description: true },
    });
  });

  it("is a no-op returning 0 when every line item already has one", async () => {
    const created = await ensureDeliverablesForCampaign("cmp_1");

    expect(created).toBe(0);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.deliverable.create).not.toHaveBeenCalled();
  });

  it("creates one deliverable per missing line item in a single batch", async () => {
    resolve(db.campaignLineItem.findMany, [
      { id: "li_1", description: "Reel" },
      { id: "li_2", description: "" },
    ]);

    const created = await ensureDeliverablesForCampaign("cmp_1");

    expect(created).toBe(2);
    expect(db.$transaction).toHaveBeenCalledOnce();
    expect(batchOps()).toEqual([
      {
        op: "deliverable.create",
        args: { data: { lineItemId: "li_1", description: "Reel" } },
      },
      {
        op: "deliverable.create",
        args: { data: { lineItemId: "li_2", description: "" } },
      },
    ]);
  });

  it("copies the line item description verbatim onto the deliverable", async () => {
    resolve(db.campaignLineItem.findMany, [{ id: "li_1", description: null }]);

    await ensureDeliverablesForCampaign("cmp_1");

    expect(batchOps()[0].args).toEqual({
      data: { lineItemId: "li_1", description: null },
    });
  });
});

describe("getDeliverableLegalityContext", () => {
  it("returns null for an unknown deliverable", async () => {
    expect(await getDeliverableLegalityContext("d_1")).toBeNull();
  });

  it("flattens status, campaign and the first released transfer id", async () => {
    resolve(db.deliverable.findUnique, {
      status: "approved",
      lineItem: {
        campaignId: "cmp_1",
        campaign: { status: "active" },
        payouts: [{ stripeTransferId: null }, { stripeTransferId: "tr_9" }],
      },
    });

    expect(await getDeliverableLegalityContext("d_1")).toEqual({
      status: "approved",
      campaignId: "cmp_1",
      campaignStatus: "active",
      payoutTransferId: "tr_9",
    });
  });

  it("reports a null transfer id when no payout has been released", async () => {
    resolve(db.deliverable.findUnique, {
      status: "pending",
      lineItem: {
        campaignId: "cmp_1",
        campaign: { status: "active" },
        payouts: [{ stripeTransferId: null }],
      },
    });

    expect(await getDeliverableLegalityContext("d_1")).toMatchObject({
      payoutTransferId: null,
    });
  });
});

describe("approveDeliverable", () => {
  it("compares and sets from pending to approved", async () => {
    const count = await approveDeliverable("d_1");

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1", status: "pending" },
      data: { status: "approved" },
    });
    expect(count).toBe(1);
  });

  it("returns 0 when the deliverable was not pending", async () => {
    resolve(db.deliverable.updateMany, {
      count: 0,
    });

    expect(await approveDeliverable("d_1")).toBe(0);
  });
});

describe("unapproveDeliverable", () => {
  it("re-checks for a released payout before flipping", async () => {
    await unapproveDeliverable("d_1");

    expect(db.payout.findFirst).toHaveBeenCalledWith({
      where: {
        lineItem: { deliverable: { id: "d_1" } },
        stripeTransferId: { not: null },
      },
      select: { id: true },
    });
  });

  it("compares and sets from approved back to pending", async () => {
    const count = await unapproveDeliverable("d_1");

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1", status: "approved" },
      data: { status: "pending" },
    });
    expect(count).toBe(1);
  });

  it("returns 0 without touching the deliverable when a transfer has fired", async () => {
    resolve(db.payout.findFirst, { id: "po_1" });

    expect(await unapproveDeliverable("d_1")).toBe(0);
    expect(db.deliverable.updateMany).not.toHaveBeenCalled();
  });

  it("returns 0 when the deliverable was not approved", async () => {
    resolve(db.deliverable.updateMany, {
      count: 0,
    });

    expect(await unapproveDeliverable("d_1")).toBe(0);
  });
});

describe("updateDeliverableDescription", () => {
  it("only rewrites the description while the deliverable is pending", async () => {
    const count = await updateDeliverableDescription("d_1", "New brief");

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1", status: "pending" },
      data: { description: "New brief" },
    });
    expect(count).toBe(1);
  });

  it("returns 0 when the deliverable is already approved", async () => {
    resolve(db.deliverable.updateMany, {
      count: 0,
    });

    expect(await updateDeliverableDescription("d_1", "New brief")).toBe(0);
  });

  it("writes an empty description without special-casing it", async () => {
    await updateDeliverableDescription("d_1", "");

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1", status: "pending" },
      data: { description: "" },
    });
  });
});
