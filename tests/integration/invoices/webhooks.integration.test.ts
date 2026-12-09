import { describe, expect, it } from "vitest";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe } from "@/lib/stripe";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import {
  activeCampaign,
  deliverWebhook,
  payBrandInvoice,
} from "../payouts/scenario";
import { fake } from "../stripe";
import {
  campaignState,
  invoiceRow,
  stripeInvoice,
  voidInStripe,
} from "./scenario";

const invoiceEvent = (stripeInvoiceId: string, fields = {}) => ({
  id: stripeInvoiceId,
  object: "invoice",
  ...fields,
});

async function openCampaign(lineAmounts = [30_000]) {
  return await activeCampaign({ lineAmounts });
}

/** A campaign whose draft brand invoice exists on Stripe and in the database. */
async function draftInvoiceCampaign() {
  const scenario = await openCampaign();
  const invoice = stripeInvoice(scenario.stripeInvoiceId);
  invoice.status = "draft";
  await prisma.invoice.update({
    where: { stripeInvoiceId: scenario.stripeInvoiceId },
    data: { stripeInvoiceStatus: "draft" },
  });
  return scenario;
}

function deleteInStripe(stripeInvoiceId: string) {
  fake.services.stripe.store.invoices.delete(stripeInvoiceId);
}

describe("brand invoice webhooks", () => {
  it("mirrors what Stripe holds now, not what the event carried", async () => {
    const scenario = await openCampaign();

    const { status } = await deliverWebhook(
      "invoice.updated",
      invoiceEvent(scenario.stripeInvoiceId, {
        status: "paid",
        amount_due: 1,
        number: "FROM-THE-EVENT",
      }),
    );

    expect(status).toBe(200);
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "open",
      stripeInvoiceAmountDue: 30_000,
      stripeInvoiceAmountPaid: 0,
      stripeInvoiceNumber: stripeInvoice(scenario.stripeInvoiceId).number,
      stripeInvoiceCurrency: "eur",
      stripeInvoiceHostedUrl: expect.stringContaining(scenario.stripeInvoiceId),
      stripeInvoicePdf: expect.stringContaining(scenario.stripeInvoiceId),
      stripeInvoiceTax: 0,
    });
  });

  it.each([
    "invoice.finalized",
    "invoice.sent",
    "invoice.marked_uncollectible",
  ])("mirrors the invoice on %s", async (type) => {
    const scenario = await openCampaign();

    await deliverWebhook(type, invoiceEvent(scenario.stripeInvoiceId));

    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceAmountDue: 30_000,
      stripeInvoiceNumber: expect.any(String),
    });
  });

  it("acknowledges an event for an invoice the app does not hold", async () => {
    const scenario = await openCampaign();
    const before = await campaignState(scenario.campaign.campaignId);
    const other = await fake.client.seedInvoice({
      customer: stripeInvoice(scenario.stripeInvoiceId).customer,
      amountCents: 1_000,
    });

    for (const type of ["invoice.updated", "invoice.paid", "invoice.voided"]) {
      const { status } = await deliverWebhook(type, invoiceEvent(other));
      expect(status).toBe(200);
    }
    const { status } = await deliverWebhook(
      "invoice.deleted",
      invoiceEvent("in_not_ours"),
    );

    expect(status).toBe(200);
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(before);
  });

  it.each(["invoice.paid", "invoice.voided"])(
    "answers 500 to %s so Stripe retries when it cannot read the invoice, and changes nothing",
    async (type) => {
      const scenario = await openCampaign();
      if (type === "invoice.voided") voidInStripe(scenario.stripeInvoiceId);
      const before = await campaignState(scenario.campaign.campaignId);
      await fake.client.failNext(STRIPE_ROUTES.getInvoice, { status: 400 });

      const { status } = await deliverWebhook(
        type,
        invoiceEvent(scenario.stripeInvoiceId),
      );

      expect(status).toBe(500);
      expect(await campaignState(scenario.campaign.campaignId)).toEqual(before);
    },
  );

  it("stores the paid invoice and when its funds land on the balance", async () => {
    const scenario = await openCampaign();

    await payBrandInvoice(scenario.stripeInvoiceId);

    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmountPaid: 30_000,
      stripeInvoicePaidAt: expect.any(Date),
      fundsAvailableAt: expect.any(Date),
    });
  });

  it("stores the paid invoice even when Stripe cannot say when its funds land", async () => {
    const scenario = await openCampaign();
    await fake.client.payInvoice(scenario.stripeInvoiceId);
    await fake.client.failNext(STRIPE_ROUTES.getCharge, {
      status: 400,
    });

    const { status } = await deliverWebhook(
      "invoice.paid",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(status).toBe(200);
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "paid",
      fundsAvailableAt: null,
    });
  });

  it("keeps the stored funds date when Stripe later shows the invoice paid with no charge", async () => {
    const scenario = await openCampaign();
    const fundsAvailableAt = new Date("2026-09-09T00:00:00.000Z");
    await prisma.invoice.update({
      where: { stripeInvoiceId: scenario.stripeInvoiceId },
      data: { fundsAvailableAt },
    });
    await stripe.invoices.pay(scenario.stripeInvoiceId, {
      paid_out_of_band: true,
    });

    const { status } = await deliverWebhook(
      "invoice.paid",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(status).toBe(200);
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "paid",
      stripeInvoicePaidAt: expect.any(Date),
      fundsAvailableAt,
    });
  });

  it("returns the campaign to draft when the invoice is voided on Stripe, keeping the void row beside a fresh draft", async () => {
    const scenario = await openCampaign();
    voidInStripe(scenario.stripeInvoiceId);

    await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    const state = await campaignState(scenario.campaign.campaignId);
    expect(state.campaign.status).toBe("draft");
    expect(state.payouts).toEqual([]);
    expect(state.invoices).toHaveLength(2);
    expect(state.invoices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          stripeInvoiceId: scenario.stripeInvoiceId,
          stripeInvoiceStatus: "void",
          stripeInvoiceVoidedAt: expect.any(Date),
        }),
        expect.objectContaining({
          stripeInvoiceStatus: "draft",
          stripeInvoiceAmountDue: 30_000,
        }),
      ]),
    );
  });

  it("keeps the campaign active when the invoice is voided after a payout left", async () => {
    const scenario = await openCampaign();
    await adminReleaseSinglePayoutAction({
      payoutId: scenario.payoutIds[0],
      allowUnpaidInvoice: true,
    });
    voidInStripe(scenario.stripeInvoiceId);

    const { status } = await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(status).toBe(200);
    const state = await campaignState(scenario.campaign.campaignId);
    expect(state.campaign.status).toBe("active");
    expect(state.payouts).toHaveLength(1);
    expect(state.invoices[0].stripeInvoiceStatus).toBe("void");
  });

  it("removes the row of a draft deleted on Stripe", async () => {
    const scenario = await draftInvoiceCampaign();
    deleteInStripe(scenario.stripeInvoiceId);

    const { status } = await deliverWebhook(
      "invoice.deleted",
      invoiceEvent(scenario.stripeInvoiceId),
    );

    expect(status).toBe(200);
    expect(
      await prisma.invoice.count({
        where: { campaignId: scenario.campaign.campaignId },
      }),
    ).toBe(0);
    expect(fake.services.requests(STRIPE_ROUTES.getInvoice)).toEqual([]);
  });
});

describe("invariant: a replayed webhook changes nothing", () => {
  it("mirrors an updated invoice once", async () => {
    const scenario = await openCampaign();
    const { event } = await deliverWebhook(
      "invoice.updated",
      invoiceEvent(scenario.stripeInvoiceId),
    );
    const mirrored = await campaignState(scenario.campaign.campaignId);

    const replay = await deliverWebhook(
      "invoice.updated",
      invoiceEvent(scenario.stripeInvoiceId),
      event,
    );

    expect(replay.status).toBe(200);
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(mirrored);
  });

  it("stores a paid invoice once when invoice.paid arrives twice", async () => {
    const scenario = await openCampaign();
    await fake.client.payInvoice(scenario.stripeInvoiceId);
    const { event } = await deliverWebhook(
      "invoice.paid",
      invoiceEvent(scenario.stripeInvoiceId),
    );
    const paid = await campaignState(scenario.campaign.campaignId);

    const replay = await deliverWebhook(
      "invoice.paid",
      invoiceEvent(scenario.stripeInvoiceId),
      event,
    );

    expect(paid.invoices[0]).toMatchObject({
      stripeInvoiceStatus: "paid",
      fundsAvailableAt: expect.any(Date),
    });
    expect(replay.status).toBe(200);
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(paid);
  });

  it("returns the campaign to draft once when invoice.voided arrives twice", async () => {
    const scenario = await openCampaign();
    voidInStripe(scenario.stripeInvoiceId);
    const { event } = await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
    );
    const reverted = await campaignState(scenario.campaign.campaignId);

    const replay = await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
      event,
    );

    expect(reverted.campaign.status).toBe("draft");
    expect(replay.status).toBe(200);
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(reverted);
  });

  it("leaves a re-activated campaign alone when an old invoice.voided arrives again", async () => {
    const scenario = await openCampaign();
    voidInStripe(scenario.stripeInvoiceId);
    const { event } = await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
    );
    const customer = stripeInvoice(scenario.stripeInvoiceId).customer;
    const reissued = await fake.client.seedInvoice({
      customer,
      amountCents: 30_000,
    });
    await prisma.invoice.create({
      data: {
        stripeInvoiceId: reissued,
        brandId: scenario.brand.brandId,
        campaignId: scenario.campaign.campaignId,
        currency: "EUR",
        stripeInvoiceStatus: "open",
      },
    });
    await prisma.campaign.update({
      where: { id: scenario.campaign.campaignId },
      data: { status: "active" },
    });
    const reactivated = await campaignState(scenario.campaign.campaignId);

    const replay = await deliverWebhook(
      "invoice.voided",
      invoiceEvent(scenario.stripeInvoiceId),
      event,
    );

    expect(replay.status).toBe(200);
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(
      reactivated,
    );
  });

  it("removes a deleted draft once when invoice.deleted arrives twice", async () => {
    const scenario = await draftInvoiceCampaign();
    deleteInStripe(scenario.stripeInvoiceId);
    const { event } = await deliverWebhook(
      "invoice.deleted",
      invoiceEvent(scenario.stripeInvoiceId),
    );
    const removed = await campaignState(scenario.campaign.campaignId);

    const replay = await deliverWebhook(
      "invoice.deleted",
      invoiceEvent(scenario.stripeInvoiceId),
      event,
    );

    expect(removed.invoices).toEqual([]);
    expect(replay.status).toBe(200);
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(removed);
  });
});
