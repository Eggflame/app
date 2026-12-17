import { describe, expect, it } from "vitest";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { afterReplySettled } from "../after-reply";
import { withMongo } from "../env";
import { fake } from "../stripe";
import {
  activeCampaign,
  createdTransfers,
  deliverWebhook,
  payout,
  replyToWebhook,
  transferRequests,
} from "./scenario";

async function autoPayoutCampaign(lineAmounts: number[]) {
  const scenario = await activeCampaign({ lineAmounts });
  await prisma.creator.update({
    where: { id: scenario.creator.creatorId },
    data: { payoutMode: "auto" },
  });
  return scenario;
}

async function payInStripe(stripeInvoiceId: string) {
  await fake.client.payInvoice(stripeInvoiceId);
  return { id: stripeInvoiceId, object: "invoice" };
}

async function invoiceStatus(stripeInvoiceId: string) {
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { stripeInvoiceId },
  });
  return invoice.stripeInvoiceStatus;
}

describe("invariant: a webhook replies before the payout releases run", () => {
  it("a paid invoice webhook replies before the releases run", async () => {
    const { payoutIds, stripeInvoiceId } = await autoPayoutCampaign([
      10_000, 20_000, 30_000,
    ]);
    const invoice = await payInStripe(stripeInvoiceId);
    const held = fake.services.holdNext(STRIPE_ROUTES.createTransfer);

    const reply = await replyToWebhook("invoice.paid", invoice);
    await held.arrived;

    expect(reply.status).toBe(200);
    expect(await invoiceStatus(stripeInvoiceId)).toBe("paid");
    expect(fake.services.stripe.store.transfers.size).toBe(0);

    held.release();
    await afterReplySettled();

    for (const payoutId of payoutIds) {
      expect(createdTransfers(payoutId)).toHaveLength(1);
      expect((await payout(payoutId)).stripeTransferId).not.toBeNull();
    }
  });

  it("a balance.available webhook replies before the releases run", async () => {
    const { payoutIds, stripeInvoiceId } = await autoPayoutCampaign([30_000]);
    await fake.client.setBalance([{ amount: 0, currency: "eur" }]);
    await deliverWebhook("invoice.paid", await payInStripe(stripeInvoiceId));
    expect((await payout(payoutIds[0])).stripeTransferId).toBeNull();
    await fake.client.setBalance([{ amount: 1_000_000, currency: "eur" }]);
    const held = fake.services.holdNext(STRIPE_ROUTES.createTransfer);

    const reply = await replyToWebhook("balance.available", {
      object: "balance",
    });
    await held.arrived;

    expect(reply.status).toBe(200);
    expect(createdTransfers(payoutIds[0])).toHaveLength(0);

    held.release();
    await afterReplySettled();

    expect(createdTransfers(payoutIds[0])).toHaveLength(1);
  });
});

describe("invariant: a release that fails after the reply is retried and never transfers twice", () => {
  it("a release that fails after the reply leaves the payout unreleased and still answers 200", async () => {
    const { payoutIds, stripeInvoiceId } = await autoPayoutCampaign([30_000]);
    await fake.client.failNext(STRIPE_ROUTES.createTransfer, {
      status: 500,
    });

    const reply = await deliverWebhook(
      "invoice.paid",
      await payInStripe(stripeInvoiceId),
    );

    expect(reply.status).toBe(200);
    expect(await invoiceStatus(stripeInvoiceId)).toBe("paid");
    expect(transferRequests()).toHaveLength(1);
    expect(createdTransfers(payoutIds[0])).toHaveLength(0);
    expect(await payout(payoutIds[0])).toMatchObject({
      stripeTransferId: null,
      transferAttemptedAt: expect.any(Date),
    });
  });

  it("the next balance.available releases a payout whose release failed after the reply, on the same key", async () => {
    const { payoutIds, stripeInvoiceId } = await autoPayoutCampaign([30_000]);
    const [payoutId] = payoutIds;
    await fake.client.failNext(STRIPE_ROUTES.createTransfer, {
      status: 500,
    });
    await deliverWebhook("invoice.paid", await payInStripe(stripeInvoiceId));
    expect((await payout(payoutId)).stripeTransferId).toBeNull();

    await deliverWebhook("balance.available", { object: "balance" });
    await deliverWebhook("balance.available", { object: "balance" });

    expect(createdTransfers(payoutId)).toHaveLength(1);
    expect((await payout(payoutId)).stripeTransferId).toBe(
      createdTransfers(payoutId)[0].id,
    );
    expect(
      new Set(transferRequests().map((request) => request.idempotencyKey)),
    ).toEqual(new Set([`payout-${payoutId}`]));
  });

  it("a redelivered paid invoice webhook while the first release runs makes one transfer per payout", async () => {
    const { payoutIds, stripeInvoiceId } = await autoPayoutCampaign([
      10_000, 20_000,
    ]);
    const invoice = await payInStripe(stripeInvoiceId);
    const held = fake.services.holdNext(STRIPE_ROUTES.createTransfer);

    const first = await replyToWebhook("invoice.paid", invoice);
    await held.arrived;
    const redelivery = await replyToWebhook("invoice.paid", invoice);
    held.release();
    await afterReplySettled();

    expect([first.status, redelivery.status]).toEqual([200, 200]);
    for (const payoutId of payoutIds) {
      expect(createdTransfers(payoutId)).toHaveLength(1);
      expect((await payout(payoutId)).stripeTransferId).toBe(
        createdTransfers(payoutId)[0].id,
      );
    }
  });
});

describe("invariant: one failing campaign does not stop the balance sweep", () => {
  it("a balance.available sweep releases the other campaigns when one campaign fails", async () => {
    await fake.client.setBalance([{ amount: 0, currency: "eur" }]);
    const broken = await autoPayoutCampaign([10_000]);
    const healthy = await autoPayoutCampaign([20_000]);
    await deliverWebhook(
      "invoice.paid",
      await payInStripe(broken.stripeInvoiceId),
    );
    await deliverWebhook(
      "invoice.paid",
      await payInStripe(healthy.stripeInvoiceId),
    );
    await withMongo(async (client) => {
      const { ObjectId } = await import("mongodb");
      await client
        .db()
        .collection("campaign")
        .updateOne(
          { _id: new ObjectId(broken.campaign.campaignId) },
          { $set: { status: "unreadable" } },
        );
    });
    await fake.client.setBalance([{ amount: 1_000_000, currency: "eur" }]);

    const reply = await deliverWebhook("balance.available", {
      object: "balance",
    });

    expect(reply.status).toBe(200);
    expect(createdTransfers(broken.payoutIds[0])).toHaveLength(0);
    expect(createdTransfers(healthy.payoutIds[0])).toHaveLength(1);
  });
});
