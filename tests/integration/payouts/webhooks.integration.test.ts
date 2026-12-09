import { describe, expect, it } from "vitest";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { prisma } from "../../helpers/db";
import { fake } from "../stripe";
import {
  activeCampaign,
  createdTransfers,
  deliverWebhook,
  payBrandInvoice,
  payout,
  releasablePayout,
  transferRequests,
} from "./scenario";

async function snapshot(payoutId: string) {
  const { updatedAt: _updatedAt, ...state } = await payout(payoutId);
  return {
    payout: state,
    notifications: await prisma.notification.count(),
    transfers: fake.services.stripe.store.transfers.size,
  };
}

function transferObject(transferId: string) {
  const transfer = fake.services.stripe.store.transfers.get(transferId);
  if (!transfer) throw new Error(`No transfer ${transferId}`);
  return { object: "transfer", ...transfer };
}

async function autoPayoutCampaign() {
  const scenario = await activeCampaign({ lineAmounts: [30_000] });
  await prisma.creator.update({
    where: { id: scenario.creator.creatorId },
    data: { payoutMode: "auto" },
  });
  return scenario;
}

describe("payout webhooks", () => {
  it("mirrors an updated transfer onto the payout that holds it", async () => {
    const scenario = await releasablePayout();
    await adminReleaseSinglePayoutAction({ payoutId: scenario.payoutId });
    const transferId = (await payout(scenario.payoutId)).stripeTransferId ?? "";

    await deliverWebhook("transfer.updated", {
      ...transferObject(transferId),
      amount: 49_000,
    });

    expect((await payout(scenario.payoutId)).stripeTransferAmount).toBe(49_000);
  });

  it("does not move a payout that holds a transfer to another transfer", async () => {
    const scenario = await releasablePayout();
    await adminReleaseSinglePayoutAction({ payoutId: scenario.payoutId });
    const other = await fake.client.seedTransfer({
      destination: scenario.creator.stripeAccountId ?? "",
      amount: 50_000,
      currency: "eur",
      metadata: { payout_id: scenario.payoutId },
    });
    const before = await snapshot(scenario.payoutId);

    await deliverWebhook("transfer.created", transferObject(other));

    expect(await snapshot(scenario.payoutId)).toEqual(before);
  });

  it("does not link a transfer that another payout holds", async () => {
    const held = await releasablePayout();
    await adminReleaseSinglePayoutAction({ payoutId: held.payoutId });
    const scenario = await releasablePayout();
    const transferId = (await payout(held.payoutId)).stripeTransferId ?? "";

    await deliverWebhook("transfer.created", {
      ...transferObject(transferId),
      id: transferId,
      metadata: { payout_id: scenario.payoutId },
    });

    expect((await payout(scenario.payoutId)).stripeTransferId).toBeNull();
    expect((await payout(held.payoutId)).stripeTransferId).toBe(transferId);
  });

  it("tells the admins again when a reversal grows, and stores the total", async () => {
    const scenario = await releasablePayout();
    await adminReleaseSinglePayoutAction({ payoutId: scenario.payoutId });
    const transferId = (await payout(scenario.payoutId)).stripeTransferId ?? "";
    const before = await prisma.notification.count();

    await fake.client.reverseTransfer(transferId, 20_000);
    await deliverWebhook("transfer.reversed", transferObject(transferId));
    const firstReversedAt = (await payout(scenario.payoutId))
      .transferReversedAt;
    await fake.client.reverseTransfer(transferId, 30_000);
    await deliverWebhook("transfer.reversed", transferObject(transferId));

    expect(await payout(scenario.payoutId)).toMatchObject({
      transferAmountReversed: 50_000,
      transferReversedAt: firstReversedAt,
    });
    expect(await prisma.notification.count()).toBe(before + 2);
  });

  it("ignores a reversal of a transfer no payout holds", async () => {
    const scenario = await releasablePayout();
    const transferId = await fake.client.seedTransfer({
      destination: scenario.creator.stripeAccountId ?? "",
      amount: 1_000,
      currency: "eur",
    });
    await fake.client.reverseTransfer(transferId, 1_000);
    const before = await snapshot(scenario.payoutId);

    const { status } = await deliverWebhook(
      "transfer.reversed",
      transferObject(transferId),
    );

    expect(status).toBe(200);
    expect(await snapshot(scenario.payoutId)).toEqual(before);
  });

  it("stores no reversal when Stripe reports none", async () => {
    const scenario = await releasablePayout();
    await adminReleaseSinglePayoutAction({ payoutId: scenario.payoutId });
    const transferId = (await payout(scenario.payoutId)).stripeTransferId ?? "";
    const before = await prisma.notification.count();

    await deliverWebhook("transfer.reversed", transferObject(transferId));

    expect(await payout(scenario.payoutId)).toMatchObject({
      transferAmountReversed: 0,
      transferReversedAt: null,
    });
    expect(await prisma.notification.count()).toBe(before);
  });
});

describe("invariant: a replayed webhook changes nothing", () => {
  it("links an unrecorded transfer through its metadata once", async () => {
    const scenario = await releasablePayout();
    const transferId = await fake.client.seedTransfer({
      destination: scenario.creator.stripeAccountId ?? "",
      amount: 50_000,
      currency: "eur",
      metadata: { payout_id: scenario.payoutId },
    });

    const { event } = await deliverWebhook(
      "transfer.created",
      transferObject(transferId),
    );
    const linked = await snapshot(scenario.payoutId);
    const replay = await deliverWebhook(
      "transfer.created",
      transferObject(transferId),
      event,
    );

    expect(linked.payout).toMatchObject({
      stripeTransferId: transferId,
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
    });
    expect(replay.status).toBe(200);
    expect(await snapshot(scenario.payoutId)).toEqual(linked);
  });

  it("mirrors a transfer reversal and tells the admins once", async () => {
    const scenario = await releasablePayout();
    await adminReleaseSinglePayoutAction({ payoutId: scenario.payoutId });
    const transferId = (await payout(scenario.payoutId)).stripeTransferId ?? "";
    await fake.client.reverseTransfer(transferId, 20_000);
    const before = await prisma.notification.count();

    const { event } = await deliverWebhook(
      "transfer.reversed",
      transferObject(transferId),
    );
    const mirrored = await snapshot(scenario.payoutId);
    const replay = await deliverWebhook(
      "transfer.reversed",
      transferObject(transferId),
      event,
    );

    expect(mirrored.payout).toMatchObject({
      stripeTransferId: transferId,
      transferAmountReversed: 20_000,
      transferReversedAt: expect.any(Date),
    });
    expect(mirrored.notifications).toBe(before + 1);
    expect(
      await prisma.notification.findFirst({ orderBy: { createdAt: "desc" } }),
    ).toMatchObject({
      type: "generic",
      title: `Creator transfer reversed for ${scenario.campaign.name}`,
      body: "Stripe reversed €200.00 of the creator transfer. The payout keeps its transfer and is not paid again automatically.",
      entity: "campaign",
      entityId: scenario.campaign.campaignId,
    });
    expect(replay.status).toBe(200);
    expect(await snapshot(scenario.payoutId)).toEqual(mirrored);
  });

  it("releases an automatic payout once when invoice.paid arrives twice", async () => {
    const { payoutIds, stripeInvoiceId } = await autoPayoutCampaign();
    await payBrandInvoice(stripeInvoiceId);
    const released = await snapshot(payoutIds[0]);

    const replay = await deliverWebhook("invoice.paid", {
      id: stripeInvoiceId,
      object: "invoice",
    });

    expect(released.payout).toMatchObject({
      stripeTransferAmount: 30_000,
      selfBillingStatus: "issued",
    });
    expect(replay.status).toBe(200);
    expect(await snapshot(payoutIds[0])).toEqual(released);
    expect(transferRequests()).toHaveLength(1);
  });

  it("releases a payout that waited on the balance once when balance.available arrives twice", async () => {
    const { payoutIds, stripeInvoiceId } = await autoPayoutCampaign();
    await fake.client.setBalance([{ amount: 0, currency: "eur" }]);
    await payBrandInvoice(stripeInvoiceId);
    expect((await payout(payoutIds[0])).stripeTransferId).toBeNull();

    await fake.client.setBalance([{ amount: 1_000_000, currency: "eur" }]);
    await deliverWebhook("balance.available", { object: "balance" });
    const released = await snapshot(payoutIds[0]);
    await deliverWebhook("balance.available", { object: "balance" });

    expect(released.payout.stripeTransferAmount).toBe(30_000);
    expect(await snapshot(payoutIds[0])).toEqual(released);
    expect(createdTransfers(payoutIds[0])).toHaveLength(1);
  });
});
