import { describe, expect, it } from "vitest";
import { adminBulkApproveDeliverablesAction } from "@/features/deliverables/actions/admin-bulk-approve-deliverables";
import { prisma } from "../../helpers/db";
import { seedPayoutScenario } from "../../helpers/seed";
import { captureLogs } from "../logs";
import { fake } from "../stripe";
import {
  ARCHIVED_AT,
  allDeliverables,
  campaignWithDeliverables,
  deliverableRow,
  LOCKED_MESSAGE,
  MISSING_ID,
} from "./scenario";

async function paidAutoPayout() {
  const scenario = await seedPayoutScenario(fake.client, {
    invoiceStatus: "paid",
  });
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

function transferDestinations() {
  return [...fake.services.stripe.store.transfers.values()]
    .map((transfer) => transfer.destination)
    .sort();
}

describe("adminBulkApproveDeliverablesAction", () => {
  it("approves every pending deliverable and reports the totals", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active", {
      count: 3,
    });
    const [first, second, untouched] = deliverableIds;
    const untouchedBefore = await deliverableRow(untouched);

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: [first, second],
    });

    expect(result).toEqual({
      data: { attempted: 2, succeeded: 2, failed: [] },
    });
    for (const id of [first, second]) {
      const row = await deliverableRow(id);
      expect(row.status).toBe("approved");
      expect(row.approvedAt).toBeInstanceOf(Date);
    }
    expect(await deliverableRow(untouched)).toEqual(untouchedBefore);
  });

  it("dedupes repeated ids and counts attempted after the dedupe", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active", {
      count: 1,
    });

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: [deliverableIds[0], deliverableIds[0], deliverableIds[0]],
    });

    expect(result).toEqual({
      data: { attempted: 1, succeeded: 1, failed: [] },
    });
  });

  it("aggregates per-row failures instead of aborting the batch", async () => {
    const active = await campaignWithDeliverables("active", { count: 1 });
    const draft = await campaignWithDeliverables("draft", { count: 1 });
    const archived = await campaignWithDeliverables("active", {
      count: 1,
      archived: true,
    });
    const okId = active.deliverableIds[0];
    const draftId = draft.deliverableIds[0];
    const archivedId = archived.deliverableIds[0];
    const draftBefore = await deliverableRow(draftId);
    const archivedBefore = await deliverableRow(archivedId);

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: [okId, MISSING_ID, draftId, archivedId],
    });

    expect(result).toEqual({
      data: {
        attempted: 4,
        succeeded: 1,
        failed: [
          { deliverableId: MISSING_ID, reason: "Deliverable not found" },
          {
            deliverableId: draftId,
            reason:
              "Deliverables can only be approved while the campaign is active.",
          },
          { deliverableId: archivedId, reason: LOCKED_MESSAGE },
        ],
      },
    });
    expect(await deliverableRow(okId)).toMatchObject({ status: "approved" });
    expect(await deliverableRow(draftId)).toEqual(draftBefore);
    expect(await deliverableRow(archivedId)).toEqual(archivedBefore);
  });

  it("counts an already-approved deliverable as a success without re-flipping or reconciling it", async () => {
    const scenario = await paidAutoPayout();
    const approvedAt = new Date("2026-02-10T10:00:00.000Z");
    await prisma.deliverable.update({
      where: { id: scenario.deliverableId },
      data: { status: "approved", approvedAt },
    });
    const before = await allDeliverables();

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: [scenario.deliverableId],
    });

    expect(result).toEqual({
      data: { attempted: 1, succeeded: 1, failed: [] },
    });
    expect(await allDeliverables()).toEqual(before);
    expect(transferDestinations()).toEqual([]);
  });

  it("captures an unexpected throw as a row failure, logs it and goes on", async () => {
    const { deliverableIds } = await campaignWithDeliverables("active", {
      count: 1,
    });
    const logged = captureLogs();

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: ["not-an-object-id", deliverableIds[0]],
    });

    expect(result.data).toMatchObject({
      attempted: 2,
      succeeded: 1,
      failed: [
        {
          deliverableId: "not-an-object-id",
          reason: expect.stringContaining("Malformed ObjectID"),
        },
      ],
    });
    expect(await deliverableRow(deliverableIds[0])).toMatchObject({
      status: "approved",
    });
    expect(logged()).toContain("Bulk approve: deliverable threw unexpectedly");
    expect(logged()).toContain('"deliverableId":"not-an-object-id"');
  });

  it("reconciles every campaign it approved, so each paid payout is released", async () => {
    const first = await paidAutoPayout();
    const second = await paidAutoPayout();

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: [first.deliverableId, second.deliverableId],
    });

    expect(result).toEqual({
      data: { attempted: 2, succeeded: 2, failed: [] },
    });
    expect(transferDestinations()).toEqual(
      [first.creator.stripeAccountId, second.creator.stripeAccountId].sort(),
    );
    const campaigns = await prisma.campaign.findMany({
      where: {
        id: {
          in: [first.campaign.campaignId, second.campaign.campaignId],
        },
      },
      select: { status: true },
    });
    expect(campaigns).toEqual([
      { status: "completed" },
      { status: "completed" },
    ]);
  });

  it("releases nothing for an archived campaign that is still active", async () => {
    const scenario = await paidAutoPayout();
    await prisma.campaign.update({
      where: { id: scenario.campaign.campaignId },
      data: { archivedAt: ARCHIVED_AT },
    });

    const result = await adminBulkApproveDeliverablesAction({
      deliverableIds: [scenario.deliverableId],
    });

    expect(result).toEqual({
      data: {
        attempted: 1,
        succeeded: 0,
        failed: [
          { deliverableId: scenario.deliverableId, reason: LOCKED_MESSAGE },
        ],
      },
    });
    expect(transferDestinations()).toEqual([]);
  });
});
