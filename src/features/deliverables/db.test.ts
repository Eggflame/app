import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/logger");

import {
  approveDeliverable,
  DeliverableAlreadyLinkedError,
  ensureDeliverablesForCampaign,
  getDeliverableLegalityContext,
  getDeliverableTrackedLink,
  mintTrackedLink,
  unapproveDeliverable,
  updateDeliverableDescription,
  updateTrackedLinkDestination,
} from "@/features/deliverables/db";
import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";

/**
 * Prisma-on-MongoDB reports a unique-index violation with `meta.target` set to
 * the bare index name (`"slug_1"`), not the array the relational connectors
 * return, so the string is the load-bearing shape here.
 */
const uniqueViolation = (target: string | string[]): Error =>
  Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
    meta: { target },
  });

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
      select: { id: true },
    });
  });

  it("is a no-op returning 0 when every line item already has one", async () => {
    const created = await ensureDeliverablesForCampaign("cmp_1");

    expect(created).toBe(0);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.deliverable.create).not.toHaveBeenCalled();
  });

  it("creates one deliverable per missing line item in a single batch", async () => {
    resolve(db.campaignLineItem.findMany, [{ id: "li_1" }, { id: "li_2" }]);

    const created = await ensureDeliverablesForCampaign("cmp_1");

    expect(created).toBe(2);
    expect(db.$transaction).toHaveBeenCalledOnce();
    expect(batchOps()).toEqual([
      {
        op: "deliverable.create",
        args: { data: { lineItemId: "li_1", description: "" } },
      },
      {
        op: "deliverable.create",
        args: { data: { lineItemId: "li_2", description: "" } },
      },
    ]);
  });
});

const ARCHIVED_AT = new Date("2026-03-01T00:00:00.000Z");

describe("getDeliverableLegalityContext", () => {
  it("returns null for an unknown deliverable", async () => {
    expect(await getDeliverableLegalityContext("d_1")).toBeNull();
  });

  it("flattens status, campaign and the first released transfer id", async () => {
    resolve(db.deliverable.findUnique, {
      status: "approved",
      lineItem: {
        campaignId: "cmp_1",
        campaign: { status: "active", archivedAt: ARCHIVED_AT },
        payouts: [{ stripeTransferId: null }, { stripeTransferId: "tr_9" }],
      },
    });

    expect(await getDeliverableLegalityContext("d_1")).toEqual({
      status: "approved",
      campaignId: "cmp_1",
      campaignStatus: "active",
      campaignArchivedAt: ARCHIVED_AT,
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
  it("compares and sets from pending to approved, stamping approvedAt", async () => {
    const count = await approveDeliverable("d_1");

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1", status: "pending" },
      data: { status: "approved", approvedAt: expect.any(Date) },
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
      data: { status: "pending", approvedAt: null },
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
  it("rewrites the description regardless of status", async () => {
    const count = await updateDeliverableDescription("d_1", "New brief");

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1" },
      data: { description: "New brief" },
    });
    expect(count).toBe(1);
  });

  it("returns 0 when the deliverable does not exist", async () => {
    resolve(db.deliverable.updateMany, {
      count: 0,
    });

    expect(await updateDeliverableDescription("d_1", "New brief")).toBe(0);
  });

  it("writes an empty description without special-casing it", async () => {
    await updateDeliverableDescription("d_1", "");

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1" },
      data: { description: "" },
    });
  });

  it("writes or clears deadline when provided", async () => {
    const deadline = new Date("2026-11-20T00:00:00.000Z");
    await updateDeliverableDescription("d_1", "Brief", deadline);

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1" },
      data: { description: "Brief", deadline },
    });

    await updateDeliverableDescription("d_1", "Brief", null);

    expect(db.deliverable.updateMany).toHaveBeenCalledWith({
      where: { id: "d_1" },
      data: { description: "Brief", deadline: null },
    });
  });
});

describe("getDeliverableTrackedLink", () => {
  it("returns null for an unknown deliverable", async () => {
    resolve(db.deliverable.findUnique, null);

    expect(await getDeliverableTrackedLink("d_missing")).toBeNull();
  });

  it("reports a deliverable that has never been minted a link", async () => {
    resolve(db.deliverable.findUnique, {
      id: "d_1",
      trackedLink: null,
      lineItem: { campaign: { status: "active", archivedAt: null } },
    });

    expect(await getDeliverableTrackedLink("d_1")).toEqual({
      trackedLink: null,
      campaign: { status: "active", archivedAt: null },
    });
    expect(db.deliverable.findUnique).toHaveBeenCalledWith({
      where: { id: "d_1" },
      select: {
        id: true,
        trackedLink: { select: { slug: true, destinationUrl: true } },
        lineItem: {
          select: { campaign: { select: { status: true, archivedAt: true } } },
        },
      },
    });
  });

  it("returns the existing link", async () => {
    resolve(db.deliverable.findUnique, {
      id: "d_1",
      trackedLink: { slug: "bcdf1234", destinationUrl: "https://brand.test" },
      lineItem: { campaign: { status: "cancelled", archivedAt: null } },
    });

    expect(await getDeliverableTrackedLink("d_1")).toEqual({
      trackedLink: { slug: "bcdf1234", destinationUrl: "https://brand.test" },
      campaign: { status: "cancelled", archivedAt: null },
    });
  });
});

describe("mintTrackedLink", () => {
  it("creates the link with a generated slug", async () => {
    vi.mocked(db.trackedLink.create).mockImplementation((async (args: {
      data: { slug: string };
    }) => ({
      slug: args.data.slug,
      destinationUrl: "https://brand.test/launch",
    })) as never);

    const link = await mintTrackedLink("d_1", "https://brand.test/launch");

    expect(db.trackedLink.create).toHaveBeenCalledTimes(1);
    expect(db.trackedLink.create).toHaveBeenCalledWith({
      data: {
        deliverableId: "d_1",
        destinationUrl: "https://brand.test/launch",
        slug: link.slug,
      },
      select: { slug: true, destinationUrl: true },
    });
    expect(link.slug).toMatch(/^[0-9bcdfghjklmnpqrstvwxyz]{8}$/);
  });

  it("retries with a fresh slug until the unique index accepts one", async () => {
    vi.mocked(db.trackedLink.create)
      .mockRejectedValueOnce(uniqueViolation("slug_1"))
      .mockRejectedValueOnce(uniqueViolation("slug_1"))
      .mockResolvedValueOnce({
        slug: "bcdf1234",
        destinationUrl: "https://brand.test",
      } as never);

    const link = await mintTrackedLink("d_1", "https://brand.test");

    expect(link.slug).toBe("bcdf1234");
    expect(db.trackedLink.create).toHaveBeenCalledTimes(3);

    const slugs = vi
      .mocked(db.trackedLink.create)
      .mock.calls.map(
        (call) => (call[0] as unknown as { data: { slug: string } }).data.slug,
      );
    expect(new Set(slugs).size).toBe(3);
  });

  it("gives up after a bounded number of collisions", async () => {
    vi.mocked(db.trackedLink.create).mockRejectedValue(
      uniqueViolation("slug_1"),
    );

    await expect(mintTrackedLink("d_1", "https://brand.test")).rejects.toThrow(
      /unique tracked link slug/i,
    );
    expect(vi.mocked(db.trackedLink.create).mock.calls.length).toBeGreaterThan(
      1,
    );
  });

  it("does not retry when the deliverable already has a link", async () => {
    vi.mocked(db.trackedLink.create).mockRejectedValue(
      uniqueViolation("deliverableId_1"),
    );

    await expect(mintTrackedLink("d_1", "https://brand.test")).rejects.toThrow(
      DeliverableAlreadyLinkedError,
    );
    expect(db.trackedLink.create).toHaveBeenCalledTimes(1);
  });

  it("also reads the array-shaped target other connectors report", async () => {
    vi.mocked(db.trackedLink.create).mockRejectedValue(
      uniqueViolation(["deliverableId_1"]),
    );

    await expect(mintTrackedLink("d_1", "https://brand.test")).rejects.toThrow(
      DeliverableAlreadyLinkedError,
    );
    expect(db.trackedLink.create).toHaveBeenCalledTimes(1);
  });

  it("rethrows a P2002 whose target shape is unrecognised", async () => {
    vi.mocked(db.trackedLink.create).mockRejectedValue(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
    );

    await expect(mintTrackedLink("d_1", "https://brand.test")).rejects.toThrow(
      "Unique constraint failed",
    );
    expect(db.trackedLink.create).toHaveBeenCalledTimes(1);
  });

  it("propagates errors that are not unique-index violations", async () => {
    vi.mocked(db.trackedLink.create).mockRejectedValue(new Error("mongo down"));

    await expect(mintTrackedLink("d_1", "https://brand.test")).rejects.toThrow(
      "mongo down",
    );
    expect(db.trackedLink.create).toHaveBeenCalledTimes(1);
  });
});

describe("updateTrackedLinkDestination", () => {
  it("repoints the destination and returns the rows touched", async () => {
    resolve(db.trackedLink.updateMany, { count: 1 });

    const count = await updateTrackedLinkDestination(
      "d_1",
      "https://brand.test/next",
    );

    expect(count).toBe(1);
    expect(db.trackedLink.updateMany).toHaveBeenCalledWith({
      where: { deliverableId: "d_1" },
      data: { destinationUrl: "https://brand.test/next" },
    });
  });

  it("returns 0 when the deliverable has no link", async () => {
    resolve(db.trackedLink.updateMany, { count: 0 });

    expect(await updateTrackedLinkDestination("d_1", "https://x.test")).toBe(0);
  });
});
