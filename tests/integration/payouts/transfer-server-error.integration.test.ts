import { describe, expect, it } from "vitest";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { formatDateTime } from "@/lib/format";
import { STRIPE_ROUTES } from "../../fakes";
import { fake } from "../stripe";
import {
  createdTransfers,
  payout,
  releasablePayout,
  transferRequests,
} from "./scenario";

const DAY_MS = 24 * 60 * 60 * 1000;

const release = (payoutId: string) =>
  adminReleaseSinglePayoutAction({ payoutId });

async function storedServerError(options: { afterExecution?: boolean } = {}) {
  await fake.client.failNext(STRIPE_ROUTES.createTransfer, {
    status: 500,
    storedUnderKey: true,
    ...options,
  });
}

async function waitingMessage(payoutId: string): Promise<string> {
  const { transferKeyUsedAt } = await payout(payoutId);
  if (!transferKeyUsedAt) throw new Error("transferKeyUsedAt is not set");
  const retryAfter = new Date(transferKeyUsedAt.getTime() + DAY_MS);
  return `The transfer is waiting for Stripe. Stripe answered it with a server error and gives the same answer until ${formatDateTime(retryAfter, { timeZoneName: "short" })}. Retry the release after that time. No transfer is sent twice.`;
}

function keys() {
  return transferRequests().map((request) => request.idempotencyKey);
}

describe("invariant: a Stripe 500 on the transfer never sends a second transfer", () => {
  it("tells the admin the transfer waits for Stripe, and until when, when Stripe replays the 500 on the same key", async () => {
    const scenario = await releasablePayout();
    await storedServerError();

    const failed = await release(scenario.payoutId);
    const waiting = await release(scenario.payoutId);

    expect(failed?.serverError).toBeDefined();
    expect(waiting?.serverError).toBe(await waitingMessage(scenario.payoutId));
    expect(keys()).toEqual([
      `payout-${scenario.payoutId}`,
      `payout-${scenario.payoutId}`,
    ]);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(0);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: null,
      transferRefusals: null,
      selfBilledInvoice: null,
    });
  });

  it("adopts the transfer a 500 left behind instead of sending another", async () => {
    const scenario = await releasablePayout();
    await storedServerError({ afterExecution: true });

    const failed = await release(scenario.payoutId);
    const retried = await release(scenario.payoutId);

    const transfers = createdTransfers(scenario.payoutId);
    expect(failed?.serverError).toBeDefined();
    expect(transfers).toHaveLength(1);
    expect(retried?.data?.transferId).toBe(transfers[0].id);
    expect(keys()).toEqual([`payout-${scenario.payoutId}`]);
    expect(await payout(scenario.payoutId)).toMatchObject({
      stripeTransferId: transfers[0].id,
      selfBillingStatus: "issued",
    });
  });

  it("sends exactly one transfer on the same key once Stripe has forgotten the key", async () => {
    const scenario = await releasablePayout();
    await storedServerError();
    await release(scenario.payoutId);
    await release(scenario.payoutId);

    await fake.client.expireIdempotencyKey(`payout-${scenario.payoutId}`);
    const released = await release(scenario.payoutId);

    const transfers = createdTransfers(scenario.payoutId);
    expect(transfers).toHaveLength(1);
    expect(released?.data?.transferId).toBe(transfers[0].id);
    expect(new Set(keys())).toEqual(new Set([`payout-${scenario.payoutId}`]));
  });

  it("counts the wait from the first use of the key a refusal moved to", async () => {
    const scenario = await releasablePayout();
    await fake.client.setBalance([{ amount: 1_000, currency: "eur" }]);
    await release(scenario.payoutId);
    const { transferAttemptedAt } = await payout(scenario.payoutId);
    await fake.client.setBalance([{ amount: 1_000_000, currency: "eur" }]);
    await storedServerError();

    await release(scenario.payoutId);
    const waiting = await release(scenario.payoutId);

    const stored = await payout(scenario.payoutId);
    expect(stored.transferRefusals).toBe(1);
    expect(stored.transferKeyUsedAt?.getTime()).toBeGreaterThan(
      transferAttemptedAt?.getTime() ?? Number.POSITIVE_INFINITY,
    );
    expect(waiting?.serverError).toBe(await waitingMessage(scenario.payoutId));
    expect(keys()).toEqual([
      `payout-${scenario.payoutId}`,
      `payout-${scenario.payoutId}-retry-1`,
      `payout-${scenario.payoutId}-retry-1`,
    ]);
    expect(createdTransfers(scenario.payoutId)).toHaveLength(0);
  });
});
