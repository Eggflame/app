import { describe, expect, it } from "vitest";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { UNCONFIRMED_TRANSFER_MESSAGE } from "@/features/payouts/unrecorded-transfers";
import { stripe } from "@/lib/stripe";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { deliverWebhook } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activate,
  activeCampaign,
  campaign,
  campaignRows,
  latestInvoice,
  payouts,
  stripeInvoices,
} from "./scenario";

async function voidedInStripe(stripeInvoiceId: string) {
  await stripe.invoices.voidInvoice(stripeInvoiceId);
  return await deliverWebhook("invoice.voided", {
    id: stripeInvoiceId,
    object: "invoice",
  });
}

describe("voiding the brand invoice in the app", () => {
  it("voids on its own key, returns the campaign to draft, drops the pending payouts and mints a fresh draft", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    await prisma.deliverable.updateMany({ data: { status: "approved" } });

    const result = await adminVoidInvoiceAction({
      invoiceId: active.invoice.id,
    });

    expect(result?.data).toEqual({ ok: true, reverted: true });
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([
      expect.objectContaining({
        idempotencyKey: `invoice-${active.invoice.id}-admin-void`,
      }),
    ]);
    const rows = await campaignRows(active.campaignId);
    expect(rows.status).toBe("draft");
    expect(rows.payouts).toEqual([]);
    expect(rows.lineItems.map((item) => item.deliverable?.status)).toEqual([
      "approved",
      "approved",
    ]);
    expect(
      rows.invoices.map((i) => [
        i.id === active.invoice.id,
        i.stripeInvoiceStatus,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [true, "void"],
        [false, "draft"],
      ]),
    );
    expect(
      stripeInvoices(active.customerId)
        .map((i) => i.status)
        .sort(),
    ).toEqual(["draft", "void"]);
  });

  it("re-activates on the fresh draft with fresh payouts", async () => {
    const active = await activeCampaign();
    await adminVoidInvoiceAction({ invoiceId: active.invoice.id });

    const again = await activate(active.campaignId);

    expect(again?.data?.status).toBe("active");
    expect(await payouts(active.campaignId)).toHaveLength(1);
    expect((await latestInvoice(active.campaignId)).stripeInvoiceStatus).toBe(
      "open",
    );
  });

  it("refuses before Stripe once a payout was released", async () => {
    const active = await activeCampaign();
    const [payout] = await payouts(active.campaignId);
    await prisma.deliverable.updateMany({ data: { status: "approved" } });
    await adminReleaseSinglePayoutAction({
      payoutId: payout.id,
      allowUnpaidInvoice: true,
    });
    fake.services.clearTraffic();

    const result = await adminVoidInvoiceAction({
      invoiceId: active.invoice.id,
    });

    expect(result?.serverError).toBe(
      "This invoice cannot be voided because a creator payout was already released.",
    );
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("refuses when a transfer attempt cannot be confirmed", async () => {
    const active = await activeCampaign();
    const [payout] = await payouts(active.campaignId);
    await prisma.payout.update({
      where: { id: payout.id },
      data: { transferAttemptedAt: new Date() },
    });
    fake.services.failNext(STRIPE_ROUTES.listTransfers, { status: 500 });

    const result = await adminVoidInvoiceAction({
      invoiceId: active.invoice.id,
    });

    expect(result?.serverError).toBe(UNCONFIRMED_TRANSFER_MESSAGE);
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
  });

  it("keeps a payout whose transfer attempt left nothing on Stripe, and re-activation reuses it", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    const [attempted] = await payouts(active.campaignId);
    await prisma.payout.update({
      where: { id: attempted.id },
      data: { transferAttemptedAt: new Date() },
    });

    await adminVoidInvoiceAction({ invoiceId: active.invoice.id });

    expect((await payouts(active.campaignId)).map((p) => p.id)).toEqual([
      attempted.id,
    ]);
    await activate(active.campaignId);
    const reseeded = await payouts(active.campaignId);
    expect(reseeded).toHaveLength(2);
    expect(reseeded.map((p) => p.id)).toContain(attempted.id);
  });
});

describe("the invoice.voided webhook", () => {
  it("returns an active campaign to draft when the invoice is voided in Stripe", async () => {
    const active = await activeCampaign();

    const { status } = await voidedInStripe(active.invoice.stripeInvoiceId);

    expect(status).toBe(200);
    expect((await campaign(active.campaignId)).status).toBe("draft");
    expect(await payouts(active.campaignId)).toEqual([]);
    expect(
      stripeInvoices(active.customerId)
        .map((i) => i.status)
        .sort(),
    ).toEqual(["draft", "void"]);
  });

  it("changes nothing when redelivered after the campaign was re-activated", async () => {
    const active = await activeCampaign();
    const { event } = await voidedInStripe(active.invoice.stripeInvoiceId);
    await activate(active.campaignId);
    const before = await campaignRows(active.campaignId);
    fake.services.clearTraffic();

    await deliverWebhook(
      "invoice.voided",
      { id: active.invoice.stripeInvoiceId, object: "invoice" },
      event,
    );

    expect(await campaignRows(active.campaignId)).toEqual({
      ...before,
      invoices: before.invoices.map((invoice) => ({
        ...invoice,
        updatedAt: expect.any(Date),
      })),
    });
    expect(fake.services.requests().filter((r) => r.method !== "GET")).toEqual(
      [],
    );
  });

  it("leaves an archived campaign active", async () => {
    const active = await activeCampaign();
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });

    await voidedInStripe(active.invoice.stripeInvoiceId);

    expect(await campaign(active.campaignId)).toMatchObject({
      status: "active",
      archivedAt: expect.any(Date),
    });
    expect(await payouts(active.campaignId)).toHaveLength(1);
    expect((await latestInvoice(active.campaignId)).stripeInvoiceStatus).toBe(
      "void",
    );
  });

  it("keeps the campaign active once a payout was released", async () => {
    const active = await activeCampaign();
    const [payout] = await payouts(active.campaignId);
    await prisma.deliverable.updateMany({ data: { status: "approved" } });
    await adminReleaseSinglePayoutAction({
      payoutId: payout.id,
      allowUnpaidInvoice: true,
    });

    await voidedInStripe(active.invoice.stripeInvoiceId);

    expect((await campaign(active.campaignId)).status).toBe("active");
    expect(await payouts(active.campaignId)).toHaveLength(1);
  });
});
