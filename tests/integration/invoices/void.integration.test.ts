import { describe, expect, it } from "vitest";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { activeCampaign, deliverWebhook, payout } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  campaignState,
  invoiceRow,
  stripeInvoice,
  voidInStripe,
} from "./scenario";

const RELEASED_MESSAGE =
  "This invoice cannot be voided because a creator payout was already released.";

async function openInvoice(lineAmounts = [30_000]) {
  const scenario = await activeCampaign({ lineAmounts });
  const invoice = await invoiceRow(scenario.stripeInvoiceId);
  return { ...scenario, invoiceId: invoice.id };
}

const voidInvoice = (invoiceId: string) =>
  adminVoidInvoiceAction({ invoiceId });

function voidRequests() {
  return fake.services.requests(STRIPE_ROUTES.voidInvoice);
}

async function releaseEarly(payoutId: string) {
  const result = await adminReleaseSinglePayoutAction({
    payoutId,
    allowUnpaidInvoice: true,
  });
  if (!result?.data) throw new Error(`Release failed: ${result?.serverError}`);
  return result.data;
}

/** A payout whose transfer reached Stripe but never the database. */
async function unrecordedTransfer(
  scenario: Awaited<ReturnType<typeof openInvoice>>,
) {
  const payoutId = scenario.payoutIds[0];
  await prisma.payout.update({
    where: { id: payoutId },
    data: { transferAttemptedAt: new Date(Date.now() - 60_000) },
  });
  return { payoutId };
}

describe("voiding a brand invoice", () => {
  it("voids the open invoice on Stripe, mirrors it and returns the campaign to draft", async () => {
    const scenario = await openInvoice();

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({ data: { ok: true, reverted: true } });
    expect(voidRequests()).toEqual([
      expect.objectContaining({
        idempotencyKey: `invoice-${scenario.invoiceId}-admin-void`,
      }),
    ]);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("void");
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "void",
      stripeInvoiceVoidedAt: expect.any(Date),
    });
    const state = await campaignState(scenario.campaign.campaignId);
    expect(state.campaign.status).toBe("draft");
    expect(state.payouts).toEqual([]);
  });

  it("voids the invoice but leaves an archived campaign alone", async () => {
    const scenario = await openInvoice();
    await prisma.campaign.update({
      where: { id: scenario.campaign.campaignId },
      data: { archivedAt: new Date() },
    });

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({ data: { ok: true, reverted: false } });
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("void");
    const state = await campaignState(scenario.campaign.campaignId);
    expect(state.campaign.status).toBe("active");
    expect(state.payouts).toHaveLength(1);
  });

  it("refuses an invoice that does not exist", async () => {
    expect(await voidInvoice("6b0000000000000000000000")).toEqual({
      serverError: "Invoice not found",
    });
  });

  it("refuses an empty invoice id before it reads anything", async () => {
    const result = await voidInvoice("");

    expect(result?.validationErrors).toBeDefined();
    expect(fake.services.requests()).toEqual([]);
  });

  it("refuses a paid invoice, judged on what Stripe says rather than the stored row", async () => {
    const scenario = await openInvoice();
    await fake.client.payInvoice(scenario.stripeInvoiceId);

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({
      serverError: "Invoice is paid and cannot be voided",
    });
    expect(voidRequests()).toEqual([]);
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "paid",
      stripeInvoiceAmountPaid: 30_000,
    });
  });

  it("refuses a draft invoice", async () => {
    const scenario = await openInvoice();
    stripeInvoice(scenario.stripeInvoiceId).status = "draft";

    expect(await voidInvoice(scenario.invoiceId)).toEqual({
      serverError: "Invoice is draft and cannot be voided",
    });
    expect(voidRequests()).toEqual([]);
  });

  it("refuses an invoice Stripe already voided, and only mirrors it", async () => {
    const scenario = await openInvoice();
    voidInStripe(scenario.stripeInvoiceId);

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({
      serverError: "Invoice is void and cannot be voided",
    });
    expect(voidRequests()).toEqual([]);
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "void",
      stripeInvoiceVoidedAt: expect.any(Date),
    });
  });

  it("voids when the only released payout was reversed in full on Stripe", async () => {
    const scenario = await openInvoice();
    const { transferId } = await releaseEarly(scenario.payoutIds[0]);
    await fake.client.reverseTransfer(transferId, 30_000);
    await deliverWebhook("transfer.reversed", {
      object: "transfer",
      ...fake.services.stripe.store.transfers.get(transferId),
    });

    const result = await voidInvoice(scenario.invoiceId);

    expect(result?.data?.ok).toBe(true);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("void");
  });

  it("voids when Stripe holds no transfer for a payout whose transfer was attempted", async () => {
    const scenario = await openInvoice();
    const { payoutId } = await unrecordedTransfer(scenario);

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({ data: { ok: true, reverted: true } });
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("void");
    expect(await payout(payoutId)).toMatchObject({ stripeTransferId: null });
  });

  it("voids on the next try with the same key", async () => {
    const scenario = await openInvoice();
    await fake.client.failNext(STRIPE_ROUTES.voidInvoice, { status: 400 });
    await voidInvoice(scenario.invoiceId);

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({ data: { ok: true, reverted: true } });
    expect(new Set(voidRequests().map((r) => r.idempotencyKey))).toEqual(
      new Set([`invoice-${scenario.invoiceId}-admin-void`]),
    );
  });
  it("a retried void sends the same key and voids once", async () => {
    const scenario = await openInvoice();
    const held = fake.services.holdNext(STRIPE_ROUTES.voidInvoice);

    const first = voidInvoice(scenario.invoiceId);
    await held.arrived;
    const second = await voidInvoice(scenario.invoiceId);
    held.release();
    const retried = await first;

    expect(second).toEqual({ data: { ok: true, reverted: true } });
    expect(retried?.serverError).toBeUndefined();
    expect(retried?.data?.ok).toBe(true);
    expect(voidRequests().map((r) => [r.idempotencyKey, r.status])).toEqual([
      [`invoice-${scenario.invoiceId}-admin-void`, 200],
      [`invoice-${scenario.invoiceId}-admin-void`, 200],
    ]);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("void");
    expect(await invoiceRow(scenario.stripeInvoiceId)).toMatchObject({
      stripeInvoiceStatus: "void",
    });
  });
});

describe("invariant: an invoice cannot be voided after a payout transfer", () => {
  it("refuses once a payout was released, and leaves the invoice open on Stripe", async () => {
    const scenario = await openInvoice();
    const { transferId } = await releaseEarly(scenario.payoutIds[0]);
    const before = await campaignState(scenario.campaign.campaignId);

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({ serverError: RELEASED_MESSAGE });
    expect(voidRequests()).toEqual([]);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("open");
    const after = await campaignState(scenario.campaign.campaignId);
    expect(after.campaign).toEqual(before.campaign);
    expect(after.payouts).toEqual(before.payouts);
    expect(after.payouts[0].stripeTransferId).toBe(transferId);
  });

  it("refuses when one of several payouts was released", async () => {
    const scenario = await openInvoice([20_000, 10_000]);
    await releaseEarly(scenario.payoutIds[1]);

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({ serverError: RELEASED_MESSAGE });
    expect(voidRequests()).toEqual([]);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("open");
  });

  it("finds a transfer that reached Stripe but not the database, links it and refuses", async () => {
    const scenario = await openInvoice();
    const { payoutId } = await unrecordedTransfer(scenario);
    const transferId = await fake.client.seedTransfer({
      destination: scenario.creator.stripeAccountId,
      amount: 30_000,
      currency: "eur",
      metadata: {
        payout_id: payoutId,
        campaign_id: scenario.campaign.campaignId,
      },
    });

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({ serverError: RELEASED_MESSAGE });
    expect(voidRequests()).toEqual([]);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("open");
    expect(await payout(payoutId)).toMatchObject({
      stripeTransferId: transferId,
    });
    expect(
      (await campaignState(scenario.campaign.campaignId)).campaign.status,
    ).toBe("active");
  });

  it("refuses when Stripe cannot say whether an attempted transfer was sent", async () => {
    const scenario = await openInvoice();
    await unrecordedTransfer(scenario);
    await fake.client.failNext(STRIPE_ROUTES.listTransfers, { status: 400 });

    const result = await voidInvoice(scenario.invoiceId);

    expect(result).toEqual({
      serverError:
        "Could not confirm whether a creator payout was already sent. Try again.",
    });
    expect(voidRequests()).toEqual([]);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("open");
  });
});

describe("invariant: a Stripe failure leaves the database unchanged", () => {
  it("keeps the invoice open, the campaign active and its payouts when Stripe refuses the void", async () => {
    const scenario = await openInvoice();
    await deliverWebhook("invoice.finalized", {
      id: scenario.stripeInvoiceId,
      object: "invoice",
    });
    const before = await campaignState(scenario.campaign.campaignId);
    await fake.client.failNext(STRIPE_ROUTES.voidInvoice, { status: 400 });

    const result = await voidInvoice(scenario.invoiceId);

    expect(result?.serverError).toBeDefined();
    expect(voidRequests()).toEqual([
      expect.objectContaining({ injectedFailure: true }),
    ]);
    expect(stripeInvoice(scenario.stripeInvoiceId).status).toBe("open");
    expect(await campaignState(scenario.campaign.campaignId)).toEqual(before);
  });
});
