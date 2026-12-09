import { expect, it } from "vitest";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { seedPayoutScenario } from "../../helpers/seed";
import { fake } from "../stripe";

it("refuses to record a transfer that another payout already holds", async () => {
  const held = await seedPayoutScenario(fake.client, {
    invoiceStatus: "paid",
    deliverableApproved: true,
  });
  const scenario = await seedPayoutScenario(fake.client, {
    invoiceStatus: "paid",
    deliverableApproved: true,
  });
  const stripeAccountId = scenario.creator.stripeAccountId ?? "";
  const transferId = await fake.client.seedTransfer({
    destination: stripeAccountId,
    amount: 50_000,
    currency: "eur",
    metadata: { payout_id: scenario.payoutId },
  });
  await prisma.payout.update({
    where: { id: held.payoutId },
    data: { stripeTransferId: transferId },
  });
  await prisma.payout.update({
    where: { id: scenario.payoutId },
    data: { transferAttemptedAt: new Date() },
  });

  const result = await adminBulkReleasePayoutsAction({
    payoutIds: [scenario.payoutId],
  });

  expect(result?.data?.failed).toEqual([
    expect.objectContaining({
      payoutId: scenario.payoutId,
      reason: expect.stringContaining("already linked to another payout"),
    }),
  ]);
  const payout = await prisma.payout.findUniqueOrThrow({
    where: { id: scenario.payoutId },
    include: { selfBilledInvoice: true },
  });
  expect(payout.stripeTransferId).toBeNull();
  expect(payout.selfBilledInvoice).toBeNull();
  expect(fake.services.requestCount(STRIPE_ROUTES.createTransfer)).toBe(0);
});
