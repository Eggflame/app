import { describe, expect, it } from "vitest";
import { adminBulkReleasePayoutsAction } from "@/features/payouts/actions/admin-bulk-release-payouts";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { MAX_AMOUNT_CENTS } from "@/lib/money";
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
  storedPayoutTypes,
  transferRequests,
} from "./scenario";

const INTEGER_BSON_TYPE = expect.stringMatching(/^(int|long)$/);

const release = (payoutId: string) =>
  adminReleaseSinglePayoutAction({ payoutId });

function transfersTo(destination: string | null) {
  return [...fake.services.stripe.store.transfers.values()].filter(
    (transfer) => transfer.destination === destination,
  );
}

function paidCharge(stripeInvoiceId: string): string {
  const invoice = fake.services.stripe.store.invoices.get(stripeInvoiceId);
  const charge = invoice?.payments.find((p) => p.status === "paid")?.charge;
  if (!charge) throw new Error(`Invoice ${stripeInvoiceId} has no paid charge`);
  return charge;
}

describe("releasing a payout", () => {
  it("sends the transfer with its payout, campaign and paid charge, then records it", async () => {
    const scenario = await releasablePayout();

    const result = await release(scenario.payoutId);

    const [transfer] = createdTransfers(scenario.payoutId);
    expect(result).toEqual({
      data: {
        payoutId: scenario.payoutId,
        transferId: transfer.id,
        amount: 50_000,
      },
    });
    expect(transferRequests()).toEqual([
      expect.objectContaining({
        idempotencyKey: `payout-${scenario.payoutId}`,
        input: {
          amount: "50000",
          currency: "eur",
          destination: scenario.creator.stripeAccountId,
          expand: ["destination_payment"],
          metadata: {
            campaign_id: scenario.campaign.campaignId,
            payout_id: scenario.payoutId,
          },
          source_transaction: paidCharge(scenario.stripeInvoiceId),
        },
      }),
    ]);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: transfer.id,
      stripeTransferAmount: 50_000,
      stripeTransferCurrency: "eur",
      creatorCurrencyAmount: 50_000,
      creatorCurrency: "eur",
      selfBillingStatus: "issued",
      selfBilledInvoice: expect.objectContaining({
        payoutId: scenario.payoutId,
      }),
    });
  });

  it("holds the payout until the brand invoice is paid", async () => {
    const { payoutIds, stripeInvoiceId } = await activeCampaign({
      lineAmounts: [40_000],
    });

    expect(await release(payoutIds[0])).toEqual({
      serverError:
        "The brand invoice must be paid before this payout can be released",
    });
    expect(transferRequests()).toEqual([]);

    await payBrandInvoice(stripeInvoiceId);
    expect((await release(payoutIds[0]))?.data?.amount).toBe(40_000);
  });
});

describe("releasing a payout, the paths around it", () => {
  it("refuses a payout that does not exist", async () => {
    expect(await release("6b0000000000000000000000")).toEqual({
      serverError: "Payout not found",
    });
  });

  it("releases before the brand pays only when the admin confirms it", async () => {
    const { payoutIds } = await activeCampaign({ lineAmounts: [40_000] });

    const confirmed = await adminReleaseSinglePayoutAction({
      payoutId: payoutIds[0],
      allowUnpaidInvoice: true,
    });

    expect(confirmed?.data?.amount).toBe(40_000);
    expect(transferRequests()[0]?.input.source_transaction).toBeUndefined();
  });

  it("refuses a payout on a cancelled campaign", async () => {
    const scenario = await releasablePayout();
    await prisma.campaign.update({
      where: { id: scenario.campaign.campaignId },
      data: { status: "cancelled" },
    });

    expect(await release(scenario.payoutId)).toEqual({
      serverError: "This campaign is cancelled. Payouts can't be released.",
    });
    expect(transferRequests()).toEqual([]);
  });

  it("completes the campaign when its last payout is released", async () => {
    const scenario = await releasablePayout();

    await release(scenario.payoutId);

    expect(
      await prisma.campaign.findUniqueOrThrow({
        where: { id: scenario.campaign.campaignId },
      }),
    ).toMatchObject({ status: "completed" });
  });
});

describe("invariant: a payout cannot be transferred twice", () => {
  it("sends no second transfer when a released payout is released again", async () => {
    const scenario = await releasablePayout();
    await release(scenario.payoutId);

    const again = await release(scenario.payoutId);

    expect(again?.data?.amount).toBe(0);
    expect(transferRequests()).toHaveLength(1);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
  });

  it("sends one transfer when two releases of the same payout overlap", async () => {
    const scenario = await releasablePayout();

    const results = await Promise.all([
      release(scenario.payoutId),
      release(scenario.payoutId),
    ]);

    const [transfer] = createdTransfers(scenario.payoutId);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
    expect(results.map((result) => result?.data?.transferId)).toContain(
      transfer.id,
    );
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: transfer.id,
      stripeTransferAmount: 50_000,
    });
    expect(
      await prisma.selfBilledInvoice.count({
        where: { payoutId: scenario.payoutId },
      }),
    ).toBe(1);
  });

  it("adopts the transfer of an earlier attempt that never reached the database, after its key expired", async () => {
    const scenario = await releasablePayout();
    await release(scenario.payoutId);
    const [first] = transfersTo(scenario.creator.stripeAccountId);
    await prisma.selfBilledInvoice.deleteMany({
      where: { payoutId: scenario.payoutId },
    });
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: {
        stripeTransferId: null,
        stripeTransferAmount: null,
        stripeTransferCurrency: null,
        stripeTransferCreatedAt: null,
        selfBillingStatus: "pending",
      },
    });
    fake.services.stripe.store.transferIdempotency.clear();

    const retry = await release(scenario.payoutId);

    expect(retry?.data?.transferId).toBe(first.id);
    expect(transfersTo(scenario.creator.stripeAccountId)).toEqual([first]);
    expect(transferRequests()).toHaveLength(1);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: first.id,
      stripeTransferAmount: 50_000,
      selfBillingStatus: "issued",
    });
  });

  it("fails a release whose transfer another payout already holds", async () => {
    const held = await releasablePayout();
    const scenario = await releasablePayout();
    const transferId = await fake.client.seedTransfer({
      destination: scenario.creator.stripeAccountId ?? "",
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

    expect(result?.data).toEqual({
      attempted: 1,
      succeeded: 0,
      failed: [
        {
          payoutId: scenario.payoutId,
          creatorName: scenario.creator.name,
          reason: `Transfer ${transferId} is already linked to another payout, so payout ${scenario.payoutId} cannot record it`,
        },
      ],
    });
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: null,
      selfBillingStatus: "pending",
      selfBilledInvoice: null,
    });
    expect(transferRequests()).toEqual([]);
  });
});

describe("invariant: a Stripe failure leaves the database unchanged", () => {
  it("records no transfer when Stripe refuses one, and the next release on a new key sends exactly one", async () => {
    const scenario = await releasablePayout();
    await fake.client.setBalance([{ amount: 20_000, currency: "eur" }]);

    const refused = await release(scenario.payoutId);

    expect(refused?.serverError).toMatch(/balance/i);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: null,
      stripeTransferAmount: null,
      creatorCurrencyAmount: null,
      selfBillingStatus: "pending",
      selfBilledInvoice: null,
      transferRefusals: 1,
    });
    expect(createdTransfers(scenario.payoutId)).toEqual([]);

    await fake.client.setBalance([{ amount: 1_000_000, currency: "eur" }]);
    const retried = await release(scenario.payoutId);

    expect(retried?.data?.amount).toBe(50_000);
    expect(transferRequests().map((r) => r.idempotencyKey)).toEqual([
      `payout-${scenario.payoutId}`,
      `payout-${scenario.payoutId}-retry-1`,
    ]);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
  });

  it("moves the key one step when two releases are refused on the same key", async () => {
    const scenario = await releasablePayout();
    await fake.client.setBalance([{ amount: 20_000, currency: "eur" }]);
    const held = fake.services.holdNext(STRIPE_ROUTES.createTransfer);

    const first = release(scenario.payoutId);
    await held.arrived;
    await release(scenario.payoutId);
    held.release();
    await first;

    expect(transferRequests().map((r) => r.idempotencyKey)).toEqual([
      `payout-${scenario.payoutId}`,
      `payout-${scenario.payoutId}`,
    ]);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: null,
      transferRefusals: 1,
    });
  });

  it("sends one transfer when a release that read the old key lands after the new key paid out", async () => {
    const scenario = await releasablePayout();
    await fake.client.setBalance([{ amount: 20_000, currency: "eur" }]);
    const held = fake.services.holdNext(STRIPE_ROUTES.getAccount);

    const stale = release(scenario.payoutId);
    await held.arrived;
    const refused = await release(scenario.payoutId);
    await fake.client.setBalance([{ amount: 1_000_000, currency: "eur" }]);
    const paid = await release(scenario.payoutId);
    held.release();
    await stale;

    expect(refused?.serverError).toMatch(/balance/i);
    expect(paid?.data?.amount).toBe(50_000);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: createdTransfers(scenario.payoutId)[0].id,
      transferRefusals: 1,
    });
  });

  it("keeps the key after a Stripe outage, so the retry cannot send a second transfer", async () => {
    const scenario = await releasablePayout();
    await fake.client.failNext(STRIPE_ROUTES.createTransfer, { status: 500 });

    const failed = await release(scenario.payoutId);

    expect(failed?.serverError).toBeDefined();
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: null,
      selfBillingStatus: "pending",
      selfBilledInvoice: null,
      transferRefusals: null,
    });

    await release(scenario.payoutId);
    expect(new Set(transferRequests().map((r) => r.idempotencyKey))).toEqual(
      new Set([`payout-${scenario.payoutId}`]),
    );
    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
  });

  it("keeps the transfer when the self-billed invoice fails, and the retry issues it without a second transfer", async () => {
    const scenario = await releasablePayout();
    await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });

    const partial = await release(scenario.payoutId);

    const [transfer] = createdTransfers(scenario.payoutId);
    expect(partial?.serverError).toMatch(
      /self-billed invoice could not be issued/,
    );
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: transfer.id,
      selfBillingStatus: "failed",
      selfBilledInvoice: null,
    });

    const retried = await release(scenario.payoutId);

    expect(retried?.data?.transferId).toBe(transfer.id);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBillingStatus: "issued",
    });
  });
});

describe("invariant: a transfer never exceeds the creator's net share of the received amount", () => {
  it("splits a converted payment by each line's share of the invoice, rounding down", async () => {
    const lineAmounts = [33_333, 33_333, 33_334];
    const platformFeeCents = 10_000;
    const receivedCents = 128_713;
    const { payoutIds, stripeInvoiceId, totalCents } = await activeCampaign({
      currency: "GBP",
      lineAmounts,
      platformFeeCents,
    });
    await payBrandInvoice(stripeInvoiceId, {
      settledAmountCents: receivedCents,
      settledCurrency: "eur",
      exchangeRate: receivedCents / totalCents,
    });

    const result = await adminBulkReleasePayoutsAction({ payoutIds });

    expect(result?.data).toMatchObject({ succeeded: 3, failed: [] });
    const shares = lineAmounts.map((amount) =>
      Math.floor((receivedCents * amount) / totalCents),
    );
    const sent = payoutIds.map((id) => createdTransfers(id)[0]);
    expect(sent.map((t) => [t.amount, t.currency])).toEqual(
      shares.map((share) => [share, "eur"]),
    );
    const creatorsShare = Math.floor(
      (receivedCents * (totalCents - platformFeeCents)) / totalCents,
    );
    expect(sent.reduce((sum, t) => sum + t.amount, 0)).toBeLessThanOrEqual(
      creatorsShare,
    );
  });

  it.each([{ canceledIsDefault: true }, { canceledIsDefault: false }])(
    "ties the transfer to the charge that paid, not to a canceled attempt ($canceledIsDefault)",
    async ({ canceledIsDefault }) => {
      const { payoutIds, stripeInvoiceId } = await activeCampaign({
        lineAmounts: [50_000],
      });
      const { chargeId } = await payBrandInvoice(stripeInvoiceId, {
        canceledAttempt: { isDefault: canceledIsDefault },
      });

      await release(payoutIds[0]);

      expect(transferRequests()[0]?.input.source_transaction).toBe(chargeId);
    },
  );

  it.each([
    { paymentMethodType: "card_present", tied: true },
    { paymentMethodType: "sepa_debit", tied: false },
    { paymentMethodType: "us_bank_account", tied: false },
  ])(
    "ties a $paymentMethodType payment to its charge: $tied",
    async ({ paymentMethodType, tied }) => {
      const { payoutIds, stripeInvoiceId } = await activeCampaign({
        lineAmounts: [50_000],
      });
      const { chargeId } = await payBrandInvoice(stripeInvoiceId, {
        paymentMethodType,
      });

      await release(payoutIds[0]);

      expect(transferRequests()[0]?.input.source_transaction).toBe(
        tied ? chargeId : undefined,
      );
      expect(createdTransfers(payoutIds[0])).toHaveLength(1);
    },
  );

  it("settles a payout in the currency Stripe holds the brand's payment in", async () => {
    const { payoutIds, stripeInvoiceId } = await activeCampaign({
      currency: "USD",
      lineAmounts: [25_000],
    });
    await payBrandInvoice(stripeInvoiceId);

    await release(payoutIds[0]);

    expect(transferRequests()[0]?.input).toMatchObject({
      amount: "25000",
      currency: "usd",
    });
    expect(await payout(payoutIds[0])).toMatchObject({
      stripeTransferAmount: 25_000,
      stripeTransferCurrency: "usd",
    });
  });
});

describe("invariant: money is stored as integer cents", () => {
  it("stores a converted transfer and the creator's landed amount as integers", async () => {
    const receivedCents = 38_461;
    const fxRate = 1.0837;
    const { payoutIds, stripeInvoiceId, totalCents, creator } =
      await activeCampaign({ currency: "GBP", lineAmounts: [33_333, 16_667] });
    const accountId = await fake.client.seedConnectAccount({
      verified: true,
      country: "us",
      fxRate,
    });
    await prisma.creator.update({
      where: { id: creator.creatorId },
      data: { stripeAccountId: accountId },
    });
    await payBrandInvoice(stripeInvoiceId, {
      settledAmountCents: receivedCents,
      settledCurrency: "eur",
      exchangeRate: receivedCents / totalCents,
    });

    await release(payoutIds[0]);

    const share = Math.floor((receivedCents * 33_333) / totalCents);
    expect(await payout(payoutIds[0])).toMatchObject({
      stripeTransferAmount: share,
      stripeTransferCurrency: "eur",
      creatorCurrencyAmount: Math.round(share * fxRate),
      creatorCurrency: "usd",
    });
    expect(
      await storedPayoutTypes(payoutIds[0], [
        "stripeTransferAmount",
        "creatorCurrencyAmount",
      ]),
    ).toEqual({
      stripeTransferAmount: INTEGER_BSON_TYPE,
      creatorCurrencyAmount: INTEGER_BSON_TYPE,
    });
  });
});

describe("invariant: the amount limit is checked in cents", () => {
  it("the amount limit is checked in cents", async () => {
    const scenario = await seedPayoutScenario(fake.client, {
      invoiceStatus: "paid",
      deliverableApproved: true,
      amountCents: MAX_AMOUNT_CENTS + 1,
    });
    fake.services.clearTraffic();

    const result = await release(scenario.payoutId);

    expect(result.serverError).toBe("Payout amount can be at most 999,999.99");
    expect(transferRequests()).toEqual([]);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: null,
      transferAttemptedAt: null,
    });
  });
});
