import { describe, expect, it } from "vitest";
import { adminApproveDeliverableAction } from "@/features/deliverables/actions/admin-deliverable";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { stripe } from "@/lib/stripe";
import { prisma } from "../../helpers/db";
import { deliverWebhook, payBrandInvoice } from "../payouts/scenario";
import { fake } from "../stripe";
import { activeCampaign, campaign, cancel, payouts } from "./scenario";

const RELEASED_CANCEL_MESSAGE =
  "A payout has already been released to a creator. Reverse the transfer in Stripe before cancelling.";

/** Releases the campaign's only payout before the brand pays, then reverses part or all of its transfer on Stripe. */
async function releasedThenReversed(
  options: { payoutMode?: "auto" | "manual" },
  share: "full" | "partial",
) {
  const active = await activeCampaign({ payoutMode: options.payoutMode });
  const [payout] = await payouts(active.campaignId);
  const deliverable = await prisma.deliverable.findFirstOrThrow({
    where: { lineItemId: payout.lineItemId ?? "" },
  });
  expect(
    (await adminApproveDeliverableAction({ deliverableId: deliverable.id }))
      ?.serverError,
  ).toBeUndefined();
  const released = await adminReleaseSinglePayoutAction({
    payoutId: payout.id,
    allowUnpaidInvoice: true,
  });
  const transferId = released?.data?.transferId ?? "";
  const transfer = fake.services.stripe.store.transfers.get(transferId);
  const amount = transfer?.amount ?? 0;
  await fake.client.reverseTransfer(
    transferId,
    share === "full" ? amount : amount / 2,
  );
  const { status } = await deliverWebhook("transfer.reversed", {
    object: "transfer",
    ...fake.services.stripe.store.transfers.get(transferId),
  });
  expect(status).toBe(200);
  return active;
}

describe("a creator transfer reversed on Stripe", () => {
  it("in full no longer blocks a cancel", async () => {
    const active = await releasedThenReversed({}, "full");

    const result = await cancel(active.campaignId);

    expect(result?.serverError).toBeUndefined();
    expect((await campaign(active.campaignId)).status).toBe("cancelled");
  });

  it("in part still blocks a cancel", async () => {
    const active = await releasedThenReversed({}, "partial");

    expect(await cancel(active.campaignId)).toEqual({
      serverError: RELEASED_CANCEL_MESSAGE,
    });
    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("in full keeps the campaign from completing when the brand pays", async () => {
    const active = await releasedThenReversed({ payoutMode: "manual" }, "full");

    await payBrandInvoice(active.invoice.stripeInvoiceId);

    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("in part still counts as released, so the campaign completes when the brand pays", async () => {
    const active = await releasedThenReversed(
      { payoutMode: "manual" },
      "partial",
    );

    await payBrandInvoice(active.invoice.stripeInvoiceId);

    expect((await campaign(active.campaignId)).status).toBe("completed");
  });

  it("in part still keeps a voided invoice from returning the campaign to draft", async () => {
    const active = await releasedThenReversed({}, "partial");

    await stripe.invoices.voidInvoice(active.invoice.stripeInvoiceId);
    await deliverWebhook("invoice.voided", {
      id: active.invoice.stripeInvoiceId,
      object: "invoice",
    });

    expect((await campaign(active.campaignId)).status).toBe("active");
  });

  it("in full lets a voided invoice return the campaign to draft", async () => {
    const active = await releasedThenReversed({}, "full");

    await stripe.invoices.voidInvoice(active.invoice.stripeInvoiceId);
    await deliverWebhook("invoice.voided", {
      id: active.invoice.stripeInvoiceId,
      object: "invoice",
    });

    expect((await campaign(active.campaignId)).status).toBe("draft");
  });
});
