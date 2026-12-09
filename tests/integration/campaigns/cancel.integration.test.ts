import { describe, expect, it } from "vitest";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { UNCONFIRMED_TRANSFER_MESSAGE } from "@/features/payouts/unrecorded-transfers";
import { stripe } from "@/lib/stripe";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { payBrandInvoice } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activeCampaign,
  campaign,
  campaignRows,
  cancel,
  draftCampaign,
  latestInvoice,
  payouts,
  stripeInvoices,
} from "./scenario";

const RELEASED_MESSAGE =
  "A payout has already been released to a creator. Reverse the transfer in Stripe before cancelling.";

async function attemptedPayout(campaignId: string) {
  const [payout] = await payouts(campaignId);
  return await prisma.payout.update({
    where: { id: payout.id },
    data: { transferAttemptedAt: new Date() },
  });
}

describe("cancelling an active campaign", () => {
  it("voids the brand invoice on its own key, mirrors it, drops the pending payouts and flips to cancelled", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });

    const result = await cancel(active.campaignId);

    expect(result?.data).toMatchObject({
      id: active.campaignId,
      status: "cancelled",
    });
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([
      expect.objectContaining({
        idempotencyKey: `invoice-${active.invoice.id}-campaign-cancel-void`,
      }),
    ]);
    expect(stripeInvoices(active.customerId)).toEqual([
      expect.objectContaining({ status: "void" }),
    ]);
    expect(await latestInvoice(active.campaignId)).toMatchObject({
      stripeInvoiceStatus: "void",
      stripeInvoiceVoidedAt: expect.any(Date),
    });
    expect(await payouts(active.campaignId)).toEqual([]);
  });

  it("skips the void when Stripe already voided the invoice, and cancels", async () => {
    const active = await activeCampaign();
    await stripe.invoices.voidInvoice(active.invoice.stripeInvoiceId);
    fake.services.clearTraffic();

    const result = await cancel(active.campaignId);

    expect(result?.data?.status).toBe("cancelled");
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect(await latestInvoice(active.campaignId)).toMatchObject({
      stripeInvoiceStatus: "void",
    });
  });

  it("refuses when Stripe says the brand paid, though the stored row says open", async () => {
    const active = await activeCampaign();
    await fake.client.payInvoice(active.invoice.stripeInvoiceId);

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toBe(
      "This campaign's invoice has already been paid. Refund the brand in Stripe before cancelling.",
    );
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect((await campaign(active.campaignId)).status).toBe("active");
    expect(await payouts(active.campaignId)).toHaveLength(1);
  });

  it("refuses after the brand paid and the webhook recorded it", async () => {
    const active = await activeCampaign();
    await payBrandInvoice(active.invoice.stripeInvoiceId);

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toMatch(/already been paid/);
    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("refuses once a payout was released to the creator", async () => {
    const active = await activeCampaign();
    const [payout] = await payouts(active.campaignId);
    await prisma.deliverable.updateMany({ data: { status: "approved" } });
    await adminReleaseSinglePayoutAction({
      payoutId: payout.id,
      allowUnpaidInvoice: true,
    });
    fake.services.clearTraffic();

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toBe(RELEASED_MESSAGE);
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect(stripeInvoices(active.customerId)[0]?.status).toBe("open");
  });

  it("refuses an archived campaign before it calls Stripe", async () => {
    const active = await activeCampaign();
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });
    const before = await campaignRows(active.campaignId);

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toBe(LOCKED_CAMPAIGN_MESSAGE);
    expect(fake.services.requests()).toEqual([]);
    expect(await campaignRows(active.campaignId)).toEqual(before);
  });

  it.each(["completed", "cancelled"] as const)(
    "refuses a %s campaign",
    async (status) => {
      const active = await activeCampaign();
      await prisma.campaign.update({
        where: { id: active.campaignId },
        data: { status },
      });

      const result = await cancel(active.campaignId);

      expect(result?.serverError).toBe(
        `Cannot transition campaign from "${status}" to "cancelled"`,
      );
      expect(fake.services.requests()).toEqual([]);
    },
  );

  it("refuses a draft, which is deleted instead", async () => {
    const draft = await draftCampaign();

    const result = await cancel(draft.campaignId);

    expect(result?.serverError).toBe(
      'Cannot transition campaign from "draft" to "cancelled"',
    );
    expect(stripeInvoices(draft.customerId)[0]?.status).toBe("draft");
  });

  it("lets one of two overlapping cancels win, and voids on one key", async () => {
    const active = await activeCampaign();

    const results = await Promise.all([
      cancel(active.campaignId),
      cancel(active.campaignId),
    ]);

    expect(results.filter((r) => r?.data?.status === "cancelled")).toHaveLength(
      1,
    );
    expect(results.map((r) => r?.serverError).filter(Boolean)).toEqual([
      expect.any(String),
    ]);
    expect(
      new Set(
        fake.services
          .requests(STRIPE_ROUTES.voidInvoice)
          .map((r) => r.idempotencyKey),
      ).size,
    ).toBe(1);
    expect((await campaign(active.campaignId)).status).toBe("cancelled");
  });
});

describe("cancelling with a payout whose transfer was attempted but not recorded", () => {
  it("links a transfer Stripe holds and refuses before any void", async () => {
    const active = await activeCampaign();
    const payout = await attemptedPayout(active.campaignId);
    const transferId = await fake.client.seedTransfer({
      destination: active.creator.stripeAccountId,
      amount: 50_000,
      currency: "eur",
      metadata: { payout_id: payout.id },
    });

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toBe(RELEASED_MESSAGE);
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect(
      await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } }),
    ).toMatchObject({ stripeTransferId: transferId });
  });

  it("refuses before any void when the lookup fails", async () => {
    const active = await activeCampaign();
    await attemptedPayout(active.campaignId);
    fake.services.failNext(STRIPE_ROUTES.listTransfers, { status: 500 });

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toBe(UNCONFIRMED_TRANSFER_MESSAGE);
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("cancels when Stripe holds no transfer, and keeps the attempted payout", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    const payout = await attemptedPayout(active.campaignId);

    const result = await cancel(active.campaignId);

    expect(result?.data?.status).toBe("cancelled");
    expect((await payouts(active.campaignId)).map((p) => p.id)).toEqual([
      payout.id,
    ]);
  });
});
