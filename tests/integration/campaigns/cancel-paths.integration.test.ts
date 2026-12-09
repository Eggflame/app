import { describe, expect, it } from "vitest";
import { adminIssueReplacementInvoiceAction } from "@/features/invoices/actions/admin-issue-replacement-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe } from "@/lib/stripe";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { captureLogs } from "../logs";
import { payBrandInvoice } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activeCampaign,
  campaign,
  cancel,
  latestInvoice,
  logEntries,
  payouts,
  stripeInvoices,
} from "./scenario";

const RELEASED_MESSAGE =
  "A payout has already been released to a creator. Reverse the transfer in Stripe before cancelling.";
const PAID_MESSAGE =
  "This campaign's invoice has already been paid. Refund the brand in Stripe before cancelling.";

async function releaseFirstPayoutEarly(campaignId: string) {
  const [first] = await payouts(campaignId);
  await prisma.deliverable.updateMany({
    where: { lineItemId: first.lineItemId ?? "" },
    data: { status: "approved" },
  });
  await adminReleaseSinglePayoutAction({
    payoutId: first.id,
    allowUnpaidInvoice: true,
  });
  fake.services.clearTraffic();
}

describe("cancelling, the paths around the void", () => {
  it("refuses when one of two payouts was released", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    await releaseFirstPayoutEarly(active.campaignId);

    const result = await cancel(active.campaignId);

    expect(result).toEqual({ serverError: RELEASED_MESSAGE });
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
    expect(await payouts(active.campaignId)).toHaveLength(2);
  });

  it("refuses when the replacement of a voided invoice was paid", async () => {
    const active = await activeCampaign();
    await releaseFirstPayoutEarly(active.campaignId);
    await stripe.invoices.voidInvoice(active.invoice.stripeInvoiceId);
    await adminIssueReplacementInvoiceAction({ campaignId: active.campaignId });
    const replacement = await latestInvoice(active.campaignId);
    await payBrandInvoice(replacement.stripeInvoiceId);
    await prisma.payout.updateMany({
      where: { campaignId: active.campaignId },
      data: { stripeTransferId: null, stripeTransferAmount: null },
    });
    await prisma.campaign.update({
      where: { id: active.campaignId },
      data: { status: "active", completedAt: null },
    });
    fake.services.clearTraffic();

    const result = await cancel(active.campaignId);

    expect(result).toEqual({ serverError: PAID_MESSAGE });
    expect(fake.services.requests(STRIPE_ROUTES.voidInvoice)).toEqual([]);
  });

  it("names Stripe's reason when it refuses the void, without its trailing full stop", async () => {
    const active = await activeCampaign();
    fake.services.failNext(STRIPE_ROUTES.voidInvoice, { status: 400 });
    const logged = captureLogs();

    const result = await cancel(active.campaignId);

    expect(result).toEqual({
      serverError: `Stripe could not void the invoice: Injected failure for ${STRIPE_ROUTES.voidInvoice}. Check the invoice in Stripe and try again.`,
    });
    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "ERROR",
        message: "Failed to void Stripe invoice while cancelling campaign",
        campaignId: active.campaignId,
        invoiceId: active.invoice.id,
      }),
    );
  });

  it("logs which invoice it could not refresh from Stripe", async () => {
    const active = await activeCampaign();
    fake.services.failNext(STRIPE_ROUTES.getInvoice, { status: 500 });
    const logged = captureLogs();

    await cancel(active.campaignId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "ERROR",
        message:
          "Failed to refresh invoice from Stripe before cancelling campaign",
        campaignId: active.campaignId,
        invoiceId: active.invoice.id,
      }),
    );
  });

  it("reports a lost race when the status changed while Stripe voided", async () => {
    const active = await activeCampaign();
    const held = fake.services.holdNext(STRIPE_ROUTES.voidInvoice);

    const cancelling = cancel(active.campaignId);
    await held.arrived;
    await prisma.campaign.update({
      where: { id: active.campaignId },
      data: { status: "completed" },
    });
    held.release();
    const result = await cancelling;

    expect(result).toEqual({
      serverError:
        "Campaign status was changed by another request. Refresh and try again.",
    });
    expect((await campaign(active.campaignId)).status).toBe("completed");
  });

  it("logs what it unwound", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    const logged = captureLogs();

    await cancel(active.campaignId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message:
          "Campaign cancelled: invoices unwound and pending payouts removed",
        campaignId: active.campaignId,
        invoiceCount: 1,
        payoutCount: 2,
      }),
    );
    expect(stripeInvoices(active.customerId)[0]?.status).toBe("void");
  });
});
