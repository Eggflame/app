import { describe, expect, it } from "vitest";
import { adminSetCampaignArchivedAction } from "@/features/campaigns/actions/admin-set-campaign-archived";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";
import { adminVoidInvoiceAction } from "@/features/invoices/actions/admin-void-invoice";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe } from "@/lib/stripe";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { captureLogs } from "../logs";
import { deliverWebhook } from "../payouts/scenario";
import { fake } from "../stripe";
import {
  activate,
  activeCampaign,
  campaign,
  cancel,
  latestInvoice,
  logEntries,
  payouts,
} from "./scenario";

const RELEASED_REASON =
  "A payout has already been released to a creator. Reverse the transfer in Stripe before returning this campaign to draft.";
const REMINT_FAILED =
  "Could not re-mint the draft invoice after reverting a campaign to draft";

async function voidedInStripe(stripeInvoiceId: string) {
  await stripe.invoices.voidInvoice(stripeInvoiceId);
  return await deliverVoided(stripeInvoiceId);
}

async function deliverVoided(stripeInvoiceId: string) {
  const { status } = await deliverWebhook("invoice.voided", {
    id: stripeInvoiceId,
    object: "invoice",
  });
  expect(status).toBe(200);
}

function processed(
  read: () => string,
  campaignId: string,
): Record<string, unknown> | undefined {
  return logEntries(read).find(
    (entry) =>
      entry.message === "Processed invoice.voided" &&
      entry.campaignId === campaignId,
  );
}

async function releaseFirstPayoutEarly(campaignId: string) {
  const [first] = await payouts(campaignId);
  await prisma.deliverable.updateMany({
    where: { lineItemId: first.lineItemId ?? "" },
    data: { status: "approved" },
  });
  const released = await adminReleaseSinglePayoutAction({
    payoutId: first.id,
    allowUnpaidInvoice: true,
  });
  expect(released?.data?.transferId).toEqual(expect.any(String));
  return first;
}

describe("the invoice.voided webhook reports what the revert did", () => {
  it("reverts an active campaign and logs how many payouts it dropped", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    const logged = captureLogs();

    await voidedInStripe(active.invoice.stripeInvoiceId);

    const entries = logEntries(logged);
    expect(entries).toContainEqual(
      expect.objectContaining({
        severity: "INFO",
        message: "Campaign reverted to draft after its invoice was voided",
        campaignId: active.campaignId,
        payoutCount: 2,
      }),
    );
    expect(processed(logged, active.campaignId)).toMatchObject({
      kind: "reverted",
    });
    expect(
      entries.filter((e) =>
        String(e.message).startsWith("Kept payouts with an unrecorded"),
      ),
    ).toEqual([]);
  });

  it("skips a cancelled campaign, whose own cancel voided the invoice", async () => {
    const active = await activeCampaign();
    await cancel(active.campaignId);
    const logged = captureLogs();

    await deliverVoided(active.invoice.stripeInvoiceId);

    expect(processed(logged, active.campaignId)).toMatchObject({
      kind: "skipped",
      reason: "Campaign is cancelled, nothing to revert",
    });
    expect((await campaign(active.campaignId)).status).toBe("cancelled");
  });

  it("skips an archived campaign and warns", async () => {
    const active = await activeCampaign();
    await adminSetCampaignArchivedAction({
      campaignId: active.campaignId,
      archived: true,
    });
    const logged = captureLogs();

    await voidedInStripe(active.invoice.stripeInvoiceId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message:
          "Campaign is archived, so it was not reverted to draft after its invoice was voided",
        campaignId: active.campaignId,
      }),
    );
    expect(processed(logged, active.campaignId)).toMatchObject({
      kind: "skipped",
      reason: "Campaign is archived. Unarchive it to revert it to draft.",
    });
  });

  it("skips a redelivery once the campaign has a live invoice again", async () => {
    const active = await activeCampaign();
    await voidedInStripe(active.invoice.stripeInvoiceId);
    await activate(active.campaignId);
    const logged = captureLogs();

    await deliverVoided(active.invoice.stripeInvoiceId);

    expect(processed(logged, active.campaignId)).toMatchObject({
      kind: "skipped",
      reason: "Campaign still has a live invoice",
    });
    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("refuses and logs an error when one of two payouts was already released", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    await releaseFirstPayoutEarly(active.campaignId);
    const logged = captureLogs();

    await voidedInStripe(active.invoice.stripeInvoiceId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "ERROR",
        message: "Invoice voided but campaign could not return to draft",
        campaignId: active.campaignId,
        reason: RELEASED_REASON,
      }),
    );
    expect((await campaign(active.campaignId)).status).toBe("active");
    expect(await payouts(active.campaignId)).toHaveLength(2);
  });

  it("keeps only the payout with an unrecorded transfer attempt, and warns with its id", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    const [attempted, pending] = await payouts(active.campaignId);
    await prisma.payout.update({
      where: { id: attempted.id },
      data: { transferAttemptedAt: new Date() },
    });
    const logged = captureLogs();

    await voidedInStripe(active.invoice.stripeInvoiceId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message:
          "Kept payouts with an unrecorded transfer attempt while reverting a campaign to draft",
        campaignId: active.campaignId,
        payoutIds: [attempted.id],
      }),
    );
    const kept = (await payouts(active.campaignId)).map((p) => p.id);
    expect(kept).toEqual([attempted.id]);
    expect(kept).not.toContain(pending.id);
  });

  it("reverts but warns when the brand lost its Stripe customer, so no draft can be minted", async () => {
    const active = await activeCampaign();
    await prisma.brand.update({
      where: { id: active.brand.brandId },
      data: { stripeCustomerId: null },
    });
    const logged = captureLogs();

    await voidedInStripe(active.invoice.stripeInvoiceId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message: REMINT_FAILED,
        campaignId: active.campaignId,
        reason: BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE,
      }),
    );
    expect((await campaign(active.campaignId)).status).toBe("draft");
    expect((await latestInvoice(active.campaignId)).stripeInvoiceStatus).toBe(
      "void",
    );
  });

  it("reverts but warns when Stripe refuses the fresh draft", async () => {
    const active = await activeCampaign();
    await stripe.invoices.voidInvoice(active.invoice.stripeInvoiceId);
    fake.services.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });
    const logged = captureLogs();

    await deliverVoided(active.invoice.stripeInvoiceId);

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "WARN",
        message: REMINT_FAILED,
        campaignId: active.campaignId,
        reason: expect.stringMatching(
          /^Stripe could not save the draft invoice: /,
        ),
      }),
    );
    expect((await campaign(active.campaignId)).status).toBe("draft");
  });
});

describe("the in-app void reports a failed revert", () => {
  it("says the invoice was voided but the campaign could not return to draft", async () => {
    const active = await activeCampaign({ amounts: [300, 200] });
    const [first] = await payouts(active.campaignId);
    const held = fake.services.holdNext(STRIPE_ROUTES.voidInvoice);

    const voiding = adminVoidInvoiceAction({ invoiceId: active.invoice.id });
    await held.arrived;
    await prisma.payout.update({
      where: { id: first.id },
      data: {
        stripeTransferId: "tr_recorded_after_the_check",
        stripeTransferAmount: 30_000,
      },
    });
    held.release();
    const result = await voiding;

    expect(result).toEqual({
      serverError: `Invoice voided, but the campaign could not return to draft. ${RELEASED_REASON}`,
    });
    expect((await campaign(active.campaignId)).status).toBe("active");
  });
});
