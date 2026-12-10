import { describe, expect, it } from "vitest";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { SELF_BILLING_CLAIM_TTL_MS } from "@/features/payouts/db";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions/admin-retry";
import { STRIPE_ROUTES } from "../../fakes";
import type { RouteKey } from "../../fakes/routes";
import { prisma } from "../../helpers/db";
import {
  createdTransfers,
  payout,
  releasablePayout,
} from "../payouts/scenario";
import { fake } from "../stripe";
import { failedIssuance, selfBilledInvoices } from "./scenario";

const release = (payoutId: string) =>
  adminReleaseSinglePayoutAction({ payoutId });

const retry = (payoutId: string) =>
  adminRetrySelfBilledInvoiceAction({ payoutId });

function issuanceRequests() {
  return fake.services
    .requests()
    .filter(
      (request) =>
        request.stripeAccount !== null &&
        request.path.startsWith("/v1/invoice"),
    );
}

const heldAt = (route: RouteKey) => fake.services.holdNext(route);

function failureNotifications(payoutId: string) {
  return prisma.notification.count({
    where: { type: "self_billing_failed", entityId: payoutId },
  });
}

/**
 * Release A stops right before it saves the draft row. Release B loads the
 * payout then (no row yet) and stops at its account check. A saves the row
 * and stops at its finalize. B goes on and reaches issuance while A holds it.
 */
async function releasesThatMeetAtIssuance(payoutId: string) {
  const beforeInsert = heldAt(STRIPE_ROUTES.createInvoiceItem);
  const first = release(payoutId);
  await beforeInsert.arrived;

  const afterLoad = heldAt(STRIPE_ROUTES.getAccount);
  const second = release(payoutId);
  await afterLoad.arrived;

  const atFinalize = heldAt(STRIPE_ROUTES.finalizeInvoice);
  beforeInsert.release();
  await atFinalize.arrived;

  afterLoad.release();
  const secondResult = await second;
  atFinalize.release();
  const firstResult = await first;
  return [firstResult, secondResult];
}

describe("two releases of one payout at once (#1048)", () => {
  it("two concurrent releases of one payout create one transfer and one self-billed invoice", async () => {
    const scenario = await releasablePayout();

    await releasesThatMeetAtIssuance(scenario.payoutId);

    expect(createdTransfers(scenario.payoutId)).toHaveLength(1);
    expect(selfBilledInvoices(scenario.payoutId)).toHaveLength(1);
    expect(
      await prisma.selfBilledInvoice.count({
        where: { payoutId: scenario.payoutId },
      }),
    ).toBe(1);
  });

  it("both releases report released or already released, never issuance_failed", async () => {
    const scenario = await releasablePayout();

    const results = await releasesThatMeetAtIssuance(scenario.payoutId);

    const [transfer] = createdTransfers(scenario.payoutId);
    expect(results).toEqual([
      {
        data: {
          payoutId: scenario.payoutId,
          transferId: transfer.id,
          amount: 50_000,
        },
      },
      {
        data: {
          payoutId: scenario.payoutId,
          transferId: transfer.id,
          amount: 0,
        },
      },
    ]);
  });

  it("an overlapping release never marks the payout failed and sends no self_billing_failed notification", async () => {
    const scenario = await releasablePayout();

    await releasesThatMeetAtIssuance(scenario.payoutId);

    expect((await payout(scenario.payoutId)).selfBillingStatus).not.toBe(
      "failed",
    );
    expect(await failureNotifications(scenario.payoutId)).toBe(0);
  });

  it("the payout ends with selfBillingStatus issued and a paid self-billed invoice", async () => {
    const scenario = await releasablePayout();

    await releasesThatMeetAtIssuance(scenario.payoutId);

    const [invoice] = selfBilledInvoices(scenario.payoutId);
    const state = await payout(scenario.payoutId);
    expect({
      stripeStatus: invoice.status,
      selfBillingStatus: state.selfBillingStatus,
      selfBillingStartedAt: state.selfBillingStartedAt,
      stripeInvoiceId: state.selfBilledInvoice?.stripeInvoiceId,
      stripeInvoiceStatus: state.selfBilledInvoice?.stripeInvoiceStatus,
    }).toEqual({
      stripeStatus: "paid",
      selfBillingStatus: "issued",
      selfBillingStartedAt: null,
      stripeInvoiceId: invoice.id,
      stripeInvoiceStatus: "paid",
    });
  });

  it("the self-billed invoice calls keep their payout-<id>-<step> idempotency keys", async () => {
    const scenario = await releasablePayout();
    fake.services.clearTraffic();

    await releasesThatMeetAtIssuance(scenario.payoutId);

    expect(issuanceRequests().map((request) => request.idempotencyKey)).toEqual(
      [
        `payout-${scenario.payoutId}-invoice`,
        `payout-${scenario.payoutId}-invoice-item`,
        `payout-${scenario.payoutId}-invoice-finalize`,
        `payout-${scenario.payoutId}-invoice-pay`,
      ],
    );
  });

  it("a release that loses the self-billed invoice row insert reports already_released", async () => {
    const scenario = await releasablePayout();
    const beforeInsert = heldAt(STRIPE_ROUTES.createInvoiceItem);
    const running = release(scenario.payoutId);
    await beforeInsert.arrived;
    const draft = [...fake.services.stripe.store.invoices.values()].find(
      (invoice) => invoice.metadata.payout_id === scenario.payoutId,
    );
    const account = fake.services.lastRequest(
      STRIPE_ROUTES.createInvoice,
    )?.stripeAccount;
    if (!draft || !account) throw new Error("Release A created no draft");
    const state = await payout(scenario.payoutId);
    await prisma.selfBilledInvoice.create({
      data: {
        payoutId: scenario.payoutId,
        campaignId: scenario.campaign.campaignId,
        creatorId: scenario.creator.creatorId,
        stripeInvoiceId: draft.id,
        stripeAccountId: account,
        stripeInvoiceStatus: "draft",
      },
    });

    beforeInsert.release();
    const result = await running;

    expect(result).toEqual({
      data: {
        payoutId: scenario.payoutId,
        transferId: state.stripeTransferId,
        amount: 0,
      },
    });
    expect((await payout(scenario.payoutId)).selfBillingStatus).not.toBe(
      "failed",
    );
    expect(await failureNotifications(scenario.payoutId)).toBe(0);
  });
});

describe("the self-billing claim", () => {
  it("a retry while issuance is in flight is refused and calls no Stripe", async () => {
    const scenario = await failedIssuance();
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { selfBillingStartedAt: new Date() },
    });

    const result = await retry(scenario.payoutId);

    expect(result?.serverError).toBe(
      "The self-billed invoice is already being issued. Try again in a moment.",
    );
    expect(issuanceRequests()).toEqual([]);
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBillingStatus: "failed",
      selfBilledInvoice: null,
    });
  });

  it("a claim older than 10 minutes counts as abandoned, so a later retry issues the invoice", async () => {
    const scenario = await failedIssuance();
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: {
        selfBillingStartedAt: new Date(
          Date.now() - SELF_BILLING_CLAIM_TTL_MS - 1000,
        ),
      },
    });

    const result = await retry(scenario.payoutId);

    expect(result).toEqual({
      data: { payoutId: scenario.payoutId, status: "issued" },
    });
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBillingStatus: "issued",
      selfBillingStartedAt: null,
    });
  });

  it("a failed issuance releases its claim, so the admin retry can issue the invoice", async () => {
    const scenario = await failedIssuance();
    expect((await payout(scenario.payoutId)).selfBillingStartedAt).toBeNull();

    const result = await retry(scenario.payoutId);

    expect(result).toEqual({
      data: { payoutId: scenario.payoutId, status: "issued" },
    });
    expect(selfBilledInvoices(scenario.payoutId)).toHaveLength(1);
  });
});
