import { describe, it } from "vitest";
import { adminTransitionCampaignStatusAction } from "@/features/campaigns/actions/admin-campaign";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { prisma } from "../../helpers/db";
import { seedBillableCampaign } from "../../helpers/seed";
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
