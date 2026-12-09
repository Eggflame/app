import { describe, expect, it } from "vitest";
import { adminTransitionCampaignStatusAction } from "@/features/campaigns/actions/admin-campaign";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { prisma } from "../../helpers/db";
import { seedBillableCampaign, seedPayoutScenario } from "../../helpers/seed";
import { activeCampaign, releasablePayout } from "../payouts/scenario";
import { fake } from "../stripe";
import { expectGolden, stableJson, stripeRequestLog } from "./golden";

function requestsSoFar() {
  return stableJson(stripeRequestLog(fake.services.requests()));
}

describe("the requests each money flow sends to Stripe", () => {
  it("releasing a payout", async () => {
    const { payoutId } = await releasablePayout();
    fake.services.clearTraffic();

    await adminReleaseSinglePayoutAction({ payoutId });

    await expectGolden("stripe-release-payout.json", requestsSoFar());
  });

  it("issuing the campaign invoice on activation", async () => {
    const { campaign } = await seedBillableCampaign(fake.client);

    fake.services.clearTraffic();

    await adminTransitionCampaignStatusAction({
      campaignId: campaign.campaignId,
      newStatus: "active",
    });

    await expectGolden("stripe-issue-invoice.json", requestsSoFar());
  });

  it("voiding the campaign invoice", async () => {
    const { stripeInvoiceId } = await activeCampaign({ lineAmounts: [40_000] });
    const invoice = await prisma.invoice.findFirstOrThrow({
      where: { stripeInvoiceId },
    });
    fake.services.clearTraffic();

    await adminVoidInvoiceAction({ invoiceId: invoice.id });

    await expectGolden("stripe-void-invoice.json", requestsSoFar());
  });
});

describe("invariant: every amount sent to Stripe equals the stored cents", () => {
  it("every amount sent to Stripe equals the stored cents", async () => {
    const released = await seedPayoutScenario(fake.client, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      amountCents: 12_345,
    });
    const issued = await seedBillableCampaign(fake.client, {
      amounts: [67_891, 2_003],
    });
    await prisma.campaign.update({
      where: { id: issued.campaign.campaignId },
      data: { platformFeeAmount: 1_111 },
    });
    fake.services.clearTraffic();

    await adminReleaseSinglePayoutAction({ payoutId: released.payoutId });
    await adminTransitionCampaignStatusAction({
      campaignId: issued.campaign.campaignId,
      newStatus: "active",
    });

    const lineItem = await prisma.campaignLineItem.findUniqueOrThrow({
      where: { id: released.lineItemId },
    });
    const payout = await prisma.payout.findUniqueOrThrow({
      where: { id: released.payoutId },
    });
    const campaign = await prisma.campaign.findUniqueOrThrow({
      where: { id: issued.campaign.campaignId },
      include: { lineItems: true },
    });
    const storedInvoiceCents =
      campaign.lineItems.reduce((sum, item) => sum + item.amount, 0) +
      campaign.platformFeeAmount;
    const sentAmounts = fake.services.requests().flatMap((request) =>
      Object.entries(request.input ?? {})
        .filter(([key]) => key.includes("amount"))
        .map(([key, value]) => [request.route, key, Number(value)]),
    );

    expect(sentAmounts).toEqual([
      ["POST /v1/transfers", "amount", lineItem.amount],
      ["POST /v1/invoiceitems", "amount", lineItem.amount],
      ["POST /v1/invoiceitems", "amount", storedInvoiceCents],
    ]);
    expect(payout.stripeTransferAmount).toBe(lineItem.amount);
    expect(storedInvoiceCents).toBe(71_005);
  });
});
