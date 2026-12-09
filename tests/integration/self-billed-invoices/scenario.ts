import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import { STRIPE_ROUTES } from "../../fakes";
import {
  type SeedCreatorOptions,
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../../helpers/seed";
import { payout } from "../payouts/scenario";
import { fake } from "../stripe";

/**
 * A released payout whose transfer reached the creator but whose self-billed
 * invoice Stripe refused, the state the retry action exists for.
 */
export async function failedIssuance(
  options: { creator?: SeedCreatorOptions; amountCents?: number } = {},
) {
  const creator = await seedCreatorWithVerifiedConnect(
    fake.client,
    options.creator,
  );
  const scenario = await seedPayoutScenario(fake.client, {
    invoiceStatus: "paid",
    deliverableApproved: true,
    creator,
    amountCents: options.amountCents,
  });
  await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });
  const released = await adminReleaseSinglePayoutAction({
    payoutId: scenario.payoutId,
  });
  const state = await payout(scenario.payoutId);
  if (state.selfBillingStatus !== "failed" || !state.stripeTransferId) {
    throw new Error(
      `Expected a failed issuance, got ${JSON.stringify(released)}`,
    );
  }
  fake.services.clearTraffic();
  return {
    ...scenario,
    stripeAccountId: creator.stripeAccountId,
    transferId: state.stripeTransferId,
  };
}

/** The self-billed invoices Stripe holds for a payout, found by their metadata. */
export function selfBilledInvoices(payoutId: string) {
  return [...fake.services.stripe.store.invoices.values()].filter(
    (invoice) => invoice.metadata.payout_id === payoutId,
  );
}
