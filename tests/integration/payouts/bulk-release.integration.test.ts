import { describe, expect, it } from "vitest";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { seedPayoutScenario } from "../../helpers/seed";
import { fake } from "../stripe";
import {
  activeCampaign,
  createdTransfers,
  payBrandInvoice,
  payout,
  releasablePayout,
  transferRequests,
} from "./scenario";

describe("releasing payouts in bulk", () => {
  it("releases what it can and names the creator of each payout it could not release", async () => {
    const ready = await releasablePayout();
    const unpaid = await seedPayoutScenario(fake.client, {
      deliverableApproved: true,
    });
    const unapproved = await seedPayoutScenario(fake.client, {
      invoiceStatus: "paid",
    });

    const result = await adminBulkReleasePayoutsAction({
      payoutIds: [ready.payoutId, unpaid.payoutId, unapproved.payoutId],
    });

    expect(result?.data).toEqual({
      attempted: 3,
      succeeded: 1,
      failed: [
        {
          payoutId: unpaid.payoutId,
          creatorName: unpaid.creator.name,
          reason:
            "The brand invoice must be paid before this payout can be released",
        },
        {
          payoutId: unapproved.payoutId,
          creatorName: unapproved.creator.name,
          reason:
            "Deliverable must be approved before this payout can be released",
        },
      ],
    });
    expect(createdTransfers(ready.payoutId)).toHaveLength(1);
    expect(transferRequests()).toHaveLength(1);
    expect((await payout(unpaid.payoutId)).stripeTransferId).toBeNull();
    expect((await payout(unapproved.payoutId)).stripeTransferId).toBeNull();
  });

  it("reports a payout that does not exist under an unknown creator", async () => {
    const result = await adminBulkReleasePayoutsAction({
      payoutIds: ["6b0000000000000000000000"],
    });

    expect(result?.data).toEqual({
      attempted: 1,
      succeeded: 0,
      failed: [
        {
          payoutId: "6b0000000000000000000000",
          creatorName: "Unknown creator",
          reason: "Payout not found",
        },
      ],
    });
  });

  it("reports a payout whose self-billed invoice failed as not released, and still settles its campaign", async () => {
    const { campaign, payoutIds, stripeInvoiceId } = await activeCampaign({
      lineAmounts: [20_000, 30_000],
    });
    await payBrandInvoice(stripeInvoiceId);
    await adminBulkReleasePayoutsAction({ payoutIds: [payoutIds[0]] });
    await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });

    const result = await adminBulkReleasePayoutsAction({
      payoutIds: [payoutIds[1]],
    });

    expect(result?.data).toMatchObject({
      attempted: 1,
      succeeded: 0,
      failed: [
        {
          payoutId: payoutIds[1],
          reason: expect.stringMatching(/self-billed invoice/i),
        },
      ],
    });
    expect(createdTransfers(payoutIds[1])).toHaveLength(1);
    expect(await payout(payoutIds[1])).toMatchObject({
      selfBillingStatus: "failed",
    });
    expect(
      await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.campaignId },
      }),
    ).toMatchObject({ status: "completed" });
  });

  it("completes the campaign when its last payout is released", async () => {
    const { campaign, payoutIds, stripeInvoiceId } = await activeCampaign({
      lineAmounts: [20_000, 30_000],
      platformFeeCents: 5_000,
    });
    await payBrandInvoice(stripeInvoiceId);

    await adminBulkReleasePayoutsAction({ payoutIds: [payoutIds[0]] });
    expect(
      await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.campaignId },
      }),
    ).toMatchObject({ status: "active" });

    const result = await adminBulkReleasePayoutsAction({ payoutIds });

    expect(result?.data).toEqual({ attempted: 2, succeeded: 2, failed: [] });
    expect(
      await prisma.campaign.findUniqueOrThrow({
        where: { id: campaign.campaignId },
      }),
    ).toMatchObject({ status: "completed" });
  });
});

describe("invariant: a payout cannot be transferred twice", () => {
  it("releases a payout listed twice in one batch once", async () => {
    const scenario = await releasablePayout();

    const result = await adminBulkReleasePayoutsAction({
      payoutIds: [scenario.payoutId, scenario.payoutId],
    });

    expect(result?.data).toEqual({ attempted: 1, succeeded: 1, failed: [] });
    expect(transferRequests()).toHaveLength(1);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
  });
});

describe("invariant: bulk release never pays before the brand", () => {
  it("ignores an allowUnpaidInvoice flag and holds a payout whose invoice is unpaid", async () => {
    const { payoutIds } = await activeCampaign({ lineAmounts: [40_000] });

    const result = await adminBulkReleasePayoutsAction({
      payoutIds,
      allowUnpaidInvoice: true,
    } as never);

    expect(result?.data).toMatchObject({ attempted: 1, succeeded: 0 });
    expect(transferRequests()).toEqual([]);
    expect(await payout(payoutIds[0])).toMatchObject({
      stripeTransferId: null,
    });
  });
});
