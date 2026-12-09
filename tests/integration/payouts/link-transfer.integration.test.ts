import { describe, expect, it } from "vitest";
import { adminLinkPayoutTransferAction } from "@/features/payouts/actions/admin-link-payout-transfer";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { fake } from "../stripe";
import { payout, releasablePayout, transferRequests } from "./scenario";

const link = (payoutId: string, transferId: string) =>
  adminLinkPayoutTransferAction({ payoutId, transferId });

async function dashboardTransfer(
  destination: string | null,
  metadata: Record<string, string> = {},
) {
  return await fake.client.seedTransfer({
    destination: destination ?? "",
    amount: 50_000,
    currency: "eur",
    metadata,
  });
}

describe("linking a transfer made outside the app", () => {
  it("records the transfer, tags it with the payout on Stripe and issues the self-billed invoice", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
    );

    const result = await link(scenario.payoutId, transferId);

    expect(result).toEqual({
      data: { payoutId: scenario.payoutId, transferId, issuanceFailed: false },
    });
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: transferId,
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
      creatorCurrencyAmount: 50_000,
      selfBillingStatus: "issued",
      selfBilledInvoice: expect.objectContaining({
        stripeInvoiceAmount: 50_000,
      }),
    });
    expect(
      fake.services.stripe.store.transfers.get(transferId)?.metadata,
    ).toMatchObject({
      campaign_id: scenario.campaign.campaignId,
      payout_id: scenario.payoutId,
    });
    expect(transferRequests()).toEqual([]);
  });

  it("refuses a transfer to another creator's account", async () => {
    const scenario = await releasablePayout();
    const other = await fake.client.seedConnectAccount({ verified: true });
    const transferId = await dashboardTransfer(other);

    const result = await link(scenario.payoutId, transferId);

    expect(result?.serverError).toBe(
      `Transfer ${transferId} went to ${other}, not to this creator's connected account ${scenario.creator.stripeAccountId}`,
    );
    expect((await payout(scenario.payoutId)).stripeTransferId).toBeNull();
  });

  it("refuses a reversed transfer", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
    );
    await fake.client.reverseTransfer(transferId, 1);

    const result = await link(scenario.payoutId, transferId);

    expect(result?.serverError).toBe(
      `Transfer ${transferId} has been reversed`,
    );
    expect((await payout(scenario.payoutId)).stripeTransferId).toBeNull();
  });
});

describe("linking a transfer, the paths around it", () => {
  it("completes the campaign when the linked payout was its last", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
    );

    await link(scenario.payoutId, transferId);

    expect(
      await prisma.campaign.findUniqueOrThrow({
        where: { id: scenario.campaign.campaignId },
      }),
    ).toMatchObject({ status: "completed" });
  });

  it("links a transfer already tagged with this payout", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
      { payout_id: scenario.payoutId },
    );

    const result = await link(scenario.payoutId, transferId);

    expect(result?.data?.transferId).toBe(transferId);
  });

  it("stores the VAT treatment when the amount includes Dutch VAT", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
    );

    await adminLinkPayoutTransferAction({
      payoutId: scenario.payoutId,
      transferId,
      amountIncludesVat: true,
    });

    expect((await payout(scenario.payoutId)).vatTreatmentOverride).toBe(
      "nl_vat_inclusive",
    );
  });

  it("keeps the link and marks the payout retryable when the self-billed invoice fails", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
    );
    await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });
    const notifications = await prisma.notification.count();

    const result = await link(scenario.payoutId, transferId);

    expect(result).toEqual({
      data: { payoutId: scenario.payoutId, transferId, issuanceFailed: true },
    });
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: transferId,
      selfBillingStatus: "failed",
      selfBilledInvoice: null,
    });
    expect(await prisma.notification.count()).toBe(notifications + 1);
    expect(
      await prisma.notification.findFirst({ orderBy: { createdAt: "desc" } }),
    ).toMatchObject({
      type: "self_billing_failed",
      title: `Self-billed invoice issuance failed for ${scenario.campaign.name}`,
      body: "Self-billed invoice issuance failed after linking a transfer. The transfer link is kept; the payout is marked retryable.",
      entity: "payout",
      entityId: scenario.payoutId,
    });
  });

  it("undoes the link when Stripe refuses to tag the transfer", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
    );
    await fake.client.failNext(STRIPE_ROUTES.updateTransfer, { status: 400 });

    const result = await link(scenario.payoutId, transferId);

    expect(result?.serverError).toBeDefined();
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: null,
      stripeTransferAmount: null,
      selfBillingStatus: "pending",
    });
  });

  it.each([
    ["a payout that does not exist", "missing-payout"],
    ["a transfer Stripe does not know", "missing-transfer"],
    ["a cancelled campaign", "cancelled"],
    ["a creator without a connected account", "no-account"],
  ])("refuses %s", async (_name, situation) => {
    const scenario = await releasablePayout();
    let payoutId = scenario.payoutId;
    let transferId = await dashboardTransfer(scenario.creator.stripeAccountId);
    let reason: string;
    switch (situation) {
      case "missing-payout":
        payoutId = "6b0000000000000000000000";
        reason = "Payout not found";
        break;
      case "missing-transfer":
        transferId = "tr_missing";
        reason = "Transfer tr_missing does not exist on Stripe";
        break;
      case "cancelled":
        await prisma.campaign.update({
          where: { id: scenario.campaign.campaignId },
          data: { status: "cancelled" },
        });
        reason =
          "This campaign is cancelled or archived. Only the internal notes can be edited.";
        break;
      default:
        await prisma.creator.update({
          where: { id: scenario.creator.creatorId },
          data: { stripeAccountId: null },
        });
        reason = "The creator has no connected Stripe account";
    }

    const result = await link(payoutId, transferId);

    expect(result).toEqual({ serverError: reason });
    expect((await payout(scenario.payoutId)).stripeTransferId).toBeNull();
  });
});

describe("invariant: a payout cannot be transferred twice", () => {
  it("refuses a transfer that another payout holds", async () => {
    const first = await releasablePayout();
    const transferId = await dashboardTransfer(first.creator.stripeAccountId);
    await link(first.payoutId, transferId);
    const second = await releasablePayout();

    const result = await link(second.payoutId, transferId);

    expect(result?.serverError).toBe(
      `Transfer ${transferId} is already linked to payout ${first.payoutId}`,
    );
    expect((await payout(second.payoutId)).stripeTransferId).toBeNull();
  });

  it("refuses a transfer tagged with another payout", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
      { payout_id: "6b0000000000000000000000" },
    );

    const result = await link(scenario.payoutId, transferId);

    expect(result?.serverError).toBe(
      `Transfer ${transferId} is tagged with payout 6b0000000000000000000000`,
    );
    expect((await payout(scenario.payoutId)).stripeTransferId).toBeNull();
  });

  it("refuses a second transfer for a payout that already has one", async () => {
    const scenario = await releasablePayout();
    const transferId = await dashboardTransfer(
      scenario.creator.stripeAccountId,
    );
    await link(scenario.payoutId, transferId);
    const another = await dashboardTransfer(scenario.creator.stripeAccountId);

    const result = await link(scenario.payoutId, another);

    expect(result?.serverError).toBe(
      `This payout is already linked to transfer ${transferId}`,
    );
    expect((await payout(scenario.payoutId)).stripeTransferId).toBe(transferId);
  });

  it("lets only one of two links at once keep the same transfer", async () => {
    const first = await releasablePayout();
    const second = await releasablePayout();
    const transferId = await dashboardTransfer(first.creator.stripeAccountId);
    await prisma.creator.update({
      where: { id: second.creator.creatorId },
      data: { stripeAccountId: first.creator.stripeAccountId },
    });

    const results = await Promise.all([
      link(first.payoutId, transferId),
      link(second.payoutId, transferId),
    ]);

    const holders = await prisma.payout.count({
      where: { stripeTransferId: transferId },
    });
    expect(holders).toBe(1);
    expect(results.filter((result) => result?.data)).toHaveLength(1);
    expect(fake.services.requestCount(STRIPE_ROUTES.createTransfer)).toBe(0);
  });
});
