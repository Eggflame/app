import { describe, expect, it } from "vitest";
import {
  adminApproveDeliverableAction,
  adminEditDeliverableBriefAction,
  adminUnapproveDeliverableAction,
} from "@/features/deliverables/actions/admin-deliverable";
import type { CampaignStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../helpers/db";
import { seedPayoutScenario } from "../../helpers/seed";
import { fake } from "../stripe";
import {
  allDeliverables,
  campaignWithDeliverables,
  deliverableRow,
  LOCKED_MESSAGE,
  MISSING_ID,
} from "./scenario";

const RACE_MESSAGE =
  "Deliverable changed since it was loaded. Refresh and try again.";

async function approvedDeliverable(
  status: CampaignStatus = "active",
  options: { archived?: boolean } = {},
) {
  const seeded = await campaignWithDeliverables(status, options);
  const [deliverableId] = seeded.deliverableIds;
  const approvedAt = new Date("2026-02-10T10:00:00.000Z");
  await prisma.deliverable.update({
    where: { id: deliverableId },
    data: { status: "approved", approvedAt },
  });
  return { ...seeded, deliverableId, approvedAt };
}

async function autoPayoutScenario(invoiceStatus: "open" | "paid") {
  const scenario = await seedPayoutScenario(fake.client, { invoiceStatus });
  await prisma.creator.update({
    where: { id: scenario.creator.creatorId },
    data: { payoutMode: "auto" },
  });
  const { id: deliverableId } = await prisma.deliverable.findUniqueOrThrow({
    where: { lineItemId: scenario.lineItemId },
    select: { id: true },
  });
  return { ...scenario, deliverableId };
}

function transfers() {
  return [...fake.services.stripe.store.transfers.values()];
}

describe("adminApproveDeliverableAction", () => {
  it("flips only this pending deliverable to approved and stamps the time", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");
    const [target, sibling] = deliverableIds;
    const siblingBefore = await deliverableRow(sibling);
    const before = new Date();

    const result = await adminApproveDeliverableAction({
      deliverableId: target,
    });

    const row = await deliverableRow(target);
    expect(row.status).toBe("approved");
    expect(row.approvedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(row.approvedAt?.getTime()).toBeLessThanOrEqual(Date.now());
    expect(result).toEqual({
      data: {
        deliverableId: target,
        status: "approved",
        approvedAt: row.approvedAt,
        transferFired: false,
      },
    });
    expect(await deliverableRow(sibling)).toEqual(siblingBefore);
  });

  it("rejects an unknown deliverable", async () => {
    await campaignWithDeliverables("active");
    const before = await allDeliverables();

    const result = await adminApproveDeliverableAction({
      deliverableId: MISSING_ID,
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
    expect(await allDeliverables()).toEqual(before);
  });

  it("rejects a deliverable that is already approved and keeps its approval time", async () => {
    const { deliverableId, approvedAt } = await approvedDeliverable();

    const result = await adminApproveDeliverableAction({ deliverableId });

    expect(result).toEqual({ serverError: "Deliverable is already approved" });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      status: "approved",
      approvedAt,
    });
  });

  it.each(["draft", "completed", "cancelled"] as const)(
    "refuses to approve while the campaign is %s",
    async (status) => {
      const { deliverableIds } = await campaignWithDeliverables(status);
      const before = await allDeliverables();

      const result = await adminApproveDeliverableAction({
        deliverableId: deliverableIds[0],
      });

      expect(result).toEqual({
        serverError:
          "Deliverables can only be approved while the campaign is active.",
      });
      expect(await allDeliverables()).toEqual(before);
    },
  );

  it("refuses to approve on an archived campaign that is still active", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active", {
      archived: true,
    });
    const before = await allDeliverables();

    const result = await adminApproveDeliverableAction({
      deliverableId: deliverableIds[0],
    });

    expect(result).toEqual({ serverError: LOCKED_MESSAGE });
    expect(await allDeliverables()).toEqual(before);
  });

  it("reports a fired transfer when the paid invoice lets reconcile release the payout", async () => {
    const scenario = await autoPayoutScenario("paid");

    const result = await adminApproveDeliverableAction({
      deliverableId: scenario.deliverableId,
    });

    expect(result.data?.transferFired).toBe(true);
    const [transfer] = transfers();
    expect(transfers()).toHaveLength(1);
    expect(transfer).toMatchObject({
      amount: 50_000,
      destination: scenario.creator.stripeAccountId,
    });
    expect(
      await prisma.payout.findUniqueOrThrow({
        where: { id: scenario.payoutId },
      }),
    ).toMatchObject({ stripeTransferId: transfer.id });
    expect(
      await prisma.campaign.findUniqueOrThrow({
        where: { id: scenario.campaign.campaignId },
        select: { status: true },
      }),
    ).toEqual({ status: "completed" });
  });

  it("reports no transfer while the invoice is still open", async () => {
    const scenario = await autoPayoutScenario("open");

    const result = await adminApproveDeliverableAction({
      deliverableId: scenario.deliverableId,
    });

    expect(result.data?.transferFired).toBe(false);
    expect(transfers()).toEqual([]);
    expect(
      await prisma.campaign.findUniqueOrThrow({
        where: { id: scenario.campaign.campaignId },
        select: { status: true },
      }),
    ).toEqual({ status: "active" });
  });

  it("rejects a malformed id with the generic error", async () => {
    await campaignWithDeliverables("active");
    const before = await allDeliverables();

    const result = await adminApproveDeliverableAction({
      deliverableId: "not-an-object-id",
    });

    expect(result).toEqual({
      serverError: "Something went wrong while executing the operation.",
    });
    expect(await allDeliverables()).toEqual(before);
  });
});

describe("adminUnapproveDeliverableAction", () => {
  it("returns only this approved deliverable to pending", async () => {
    const { deliverableId, deliverableIds } = await approvedDeliverable();
    const sibling = deliverableIds[1];
    await prisma.deliverable.update({
      where: { id: sibling },
      data: { status: "approved", approvedAt: new Date() },
    });
    const siblingBefore = await deliverableRow(sibling);

    const result = await adminUnapproveDeliverableAction({ deliverableId });

    expect(result).toEqual({ data: { deliverableId, status: "pending" } });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      status: "pending",
      approvedAt: null,
    });
    expect(await deliverableRow(sibling)).toEqual(siblingBefore);
  });

  it("un-approves a row whose release claim is stored as null", async () => {
    const { deliverableId } = await approvedDeliverable();
    const unset = { id: deliverableId, releaseClaimedAt: { isSet: false } };
    expect(await prisma.deliverable.count({ where: unset })).toBe(1);
    await prisma.deliverable.update({
      where: { id: deliverableId },
      data: { releaseClaimedAt: null },
    });
    expect(await prisma.deliverable.count({ where: unset })).toBe(0);

    const result = await adminUnapproveDeliverableAction({ deliverableId });

    expect(result).toEqual({ data: { deliverableId, status: "pending" } });
  });

  it("rejects an unknown deliverable", async () => {
    const result = await adminUnapproveDeliverableAction({
      deliverableId: MISSING_ID,
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
  });

  it("refuses to un-approve a deliverable that is still pending", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");
    const before = await allDeliverables();

    const result = await adminUnapproveDeliverableAction({
      deliverableId: deliverableIds[0],
    });

    expect(result).toEqual({
      serverError: "Only approved deliverables can be un-approved.",
    });
    expect(await allDeliverables()).toEqual(before);
  });

  it.each([
    ["cancelled", "cancelled", false],
    ["archived", "active", true],
  ] as const)(
    "refuses to un-approve on a %s campaign",
    async (_state, status, archived) => {
      const { deliverableId } = await approvedDeliverable(status, {
        archived,
      });
      const before = await allDeliverables();

      const result = await adminUnapproveDeliverableAction({ deliverableId });

      expect(result).toEqual({ serverError: LOCKED_MESSAGE });
      expect(await allDeliverables()).toEqual(before);
    },
  );

  it("freezes once a payout transfer is recorded", async () => {
    const scenario = await seedPayoutScenario(fake.client, {
      deliverableApproved: true,
    });
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { stripeTransferId: "tr_seeded" },
    });
    const before = await allDeliverables();

    const result = await adminUnapproveDeliverableAction({
      deliverableId: before[0].id,
    });

    expect(result).toEqual({
      serverError:
        "This payout has already been released; the deliverable can no longer be un-approved.",
    });
    expect(await allDeliverables()).toEqual(before);
  });

  it("freezes once a transfer was attempted, even before it is recorded", async () => {
    const scenario = await seedPayoutScenario(fake.client, {
      deliverableApproved: true,
    });
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { transferAttemptedAt: new Date() },
    });
    const before = await allDeliverables();

    const result = await adminUnapproveDeliverableAction({
      deliverableId: before[0].id,
    });

    expect(result).toEqual({
      serverError:
        "A transfer for this payout was already started; the deliverable can no longer be un-approved.",
    });
    expect(await allDeliverables()).toEqual(before);
  });

  it("returns the race error once the release has claimed the deliverable", async () => {
    const { deliverableId } = await approvedDeliverable();
    await prisma.deliverable.update({
      where: { id: deliverableId },
      data: { releaseClaimedAt: new Date() },
    });
    const before = await allDeliverables();

    const result = await adminUnapproveDeliverableAction({ deliverableId });

    expect(result).toEqual({ serverError: RACE_MESSAGE });
    expect(await allDeliverables()).toEqual(before);
  });
});

describe("Approve then Undo", () => {
  it("returns the deliverable to pending when the approval matches", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");
    const [deliverableId] = deliverableIds;
    const approved = await adminApproveDeliverableAction({ deliverableId });

    const result = await adminUnapproveDeliverableAction({
      deliverableId,
      approvedAt: approved.data?.approvedAt as Date,
    });

    expect(result).toEqual({ data: { deliverableId, status: "pending" } });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      status: "pending",
      approvedAt: null,
    });
  });

  it("refuses when a newer approval replaced the one being undone", async () => {
    const { deliverableId, approvedAt } = await approvedDeliverable();
    const before = await allDeliverables();

    const result = await adminUnapproveDeliverableAction({
      deliverableId,
      approvedAt: new Date(approvedAt.getTime() - 60_000),
    });

    expect(result).toEqual({ serverError: RACE_MESSAGE });
    expect(await allDeliverables()).toEqual(before);
  });
});

describe("adminEditDeliverableBriefAction", () => {
  it("rewrites the brief of only this deliverable and leaves the deadline alone", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");
    const [target, sibling] = deliverableIds;
    const deadline = new Date("2026-11-20T00:00:00.000Z");
    await prisma.deliverable.update({
      where: { id: target },
      data: { deadline },
    });
    const siblingBefore = await deliverableRow(sibling);

    const result = await adminEditDeliverableBriefAction({
      deliverableId: target,
      description: "One TikTok, 30s",
    });

    expect(result).toEqual({
      data: { deliverableId: target, description: "One TikTok, 30s" },
    });
    expect(await deliverableRow(target)).toMatchObject({
      description: "One TikTok, 30s",
      deadline,
    });
    expect(await deliverableRow(sibling)).toEqual(siblingBefore);
  });

  it("edits the brief of an approved deliverable without changing its status", async () => {
    const { deliverableId, approvedAt } = await approvedDeliverable();

    const result = await adminEditDeliverableBriefAction({
      deliverableId,
      description: "New brief",
    });

    expect(result).toEqual({
      data: { deliverableId, description: "New brief" },
    });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      description: "New brief",
      status: "approved",
      approvedAt,
    });
  });

  it("accepts an empty description", async () => {
    const { deliverableIds } = await campaignWithDeliverables("draft");

    const result = await adminEditDeliverableBriefAction({
      deliverableId: deliverableIds[0],
      description: "",
    });

    expect(result).toEqual({
      data: { deliverableId: deliverableIds[0], description: "" },
    });
    expect(await deliverableRow(deliverableIds[0])).toMatchObject({
      description: "",
    });
  });

  it("sets, then clears the deadline with the brief", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active");
    const [deliverableId] = deliverableIds;

    const set = await adminEditDeliverableBriefAction({
      deliverableId,
      description: "One YouTube video",
      deadline: "2026-11-25",
    });

    expect(set).toEqual({
      data: {
        deliverableId,
        description: "One YouTube video",
        deadline: "2026-11-25",
      },
    });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      deadline: new Date("2026-11-25T00:00:00.000Z"),
    });

    const cleared = await adminEditDeliverableBriefAction({
      deliverableId,
      description: "One YouTube video",
      deadline: null,
    });

    expect(cleared).toEqual({
      data: {
        deliverableId,
        description: "One YouTube video",
        deadline: null,
      },
    });
    expect(await deliverableRow(deliverableId)).toMatchObject({
      deadline: null,
    });
  });

  it("rejects an unknown deliverable", async () => {
    const result = await adminEditDeliverableBriefAction({
      deliverableId: MISSING_ID,
      description: "New brief",
    });

    expect(result).toEqual({ serverError: "Deliverable not found" });
  });

  it.each([
    ["cancelled", "cancelled", false],
    ["archived", "active", true],
  ] as const)(
    "refuses to edit the brief on a %s campaign",
    async (_state, status, archived) => {
      const { deliverableIds } = await campaignWithDeliverables(status, {
        archived,
      });
      const before = await allDeliverables();

      const result = await adminEditDeliverableBriefAction({
        deliverableId: deliverableIds[0],
        description: "New brief",
      });

      expect(result).toEqual({ serverError: LOCKED_MESSAGE });
      expect(await allDeliverables()).toEqual(before);
    },
  );
});
