import { describe, expect, it } from "vitest";
import { compareCampaign } from "@/features/money-reconciler/compare";
import { readStripeState } from "@/features/money-reconciler/read";
import type { ReconcileCampaign } from "@/features/money-reconciler/types";
import { createTransferableAccount } from "./helpers/connect";
import { contractMetadata, runId, stripe } from "./helpers/context";
import { createCustomer } from "./helpers/customer";
import {
  chargeOfInvoice,
  createDraftInvoice,
  DEFAULT_CURRENCY,
  finalizeAndPay,
} from "./helpers/invoice";

const CHARGE_AMOUNT = 1000;
const REFUND_AMOUNT = 300;
const TRANSFER_AMOUNT = 400;
const REVERSAL_AMOUNT = 100;

describe("money reconciler", () => {
  it("reports a refund, a wrong transfer amount, a reversal and missing self-billed invoices", async () => {
    const customer = await createCustomer();
    const draft = await createDraftInvoice({
      customer: customer.id,
      items: [{ amount: CHARGE_AMOUNT, description: "Contract item" }],
    });
    const paid = await finalizeAndPay(draft.id, customer.id);
    expect(paid.status).toBe("paid");

    const charge = await chargeOfInvoice(draft.id);
    const refund = await stripe.refunds.create({
      charge: charge.id,
      amount: REFUND_AMOUNT,
      metadata: contractMetadata,
    });
    console.info(`refund ${refund.id} ${REFUND_AMOUNT}`);

    const account = await createTransferableAccount();
    const campaignId = `contract-${runId}`;
    const payoutId = `contract-payout-${runId}`;
    const transfer = await stripe.transfers.create({
      amount: TRANSFER_AMOUNT,
      currency: DEFAULT_CURRENCY,
      destination: account.id,
      source_transaction: charge.id,
      metadata: {
        ...contractMetadata,
        campaign_id: campaignId,
        payout_id: payoutId,
      },
    });
    console.info(`transfer ${transfer.id} ${TRANSFER_AMOUNT}`);
    const reversal = await stripe.transfers.createReversal(transfer.id, {
      amount: REVERSAL_AMOUNT,
    });
    console.info(`reversal ${reversal.id} ${REVERSAL_AMOUNT}`);

    const dbPayout = (stripeTransferId: string | null) => ({
      id: payoutId,
      stripeTransferId,
      stripeTransferAmount: TRANSFER_AMOUNT + 50,
      stripeTransferCurrency: DEFAULT_CURRENCY,
      transferAmountReversed: null,
      lineItem: { creator: { stripeAccountId: account.id } },
      selfBilledInvoice: null,
    });
    const dbCampaign = (
      stripeTransferId: string | null,
    ): ReconcileCampaign => ({
      id: campaignId,
      createdAt: new Date(Date.now() - 60 * 60 * 1000),
      invoices: [
        {
          stripeInvoiceId: paid.id,
          stripeInvoiceStatus: "paid",
          stripeInvoiceAmountDue: CHARGE_AMOUNT,
          stripeInvoiceAmountPaid: CHARGE_AMOUNT,
          stripeInvoiceCurrency: DEFAULT_CURRENCY,
          amountRefunded: null,
          amountCredited: null,
        },
      ],
      payouts: [dbPayout(stripeTransferId)],
    });

    const linked = dbCampaign(transfer.id);
    const mismatches = compareCampaign(
      linked,
      await readStripeState(stripe, linked),
    );
    console.info(JSON.stringify(mismatches));

    expect(mismatches).toContainEqual(
      expect.objectContaining({
        kind: "refund_unrecorded",
        entityId: paid.id,
        db: { amountRefunded: 0 },
        stripe: { amountRefunded: REFUND_AMOUNT },
      }),
    );
    expect(mismatches).toContainEqual(
      expect.objectContaining({
        kind: "transfer_amount",
        entityId: transfer.id,
        stripe: { amount: TRANSFER_AMOUNT, currency: DEFAULT_CURRENCY },
      }),
    );
    expect(mismatches).toContainEqual(
      expect.objectContaining({
        kind: "transfer_reversed",
        entityId: transfer.id,
        stripe: { amountReversed: REVERSAL_AMOUNT, reversalIds: [reversal.id] },
      }),
    );
    expect(mismatches).toContainEqual(
      expect.objectContaining({
        kind: "self_billed_missing",
        entityId: payoutId,
        db: null,
        stripe: null,
      }),
    );
    expect(mismatches.map((m) => m.kind)).not.toContain("invoice_status");
    expect(mismatches.map((m) => m.kind)).not.toContain("invoice_amount");

    const unlinked = dbCampaign(null);
    const orphan = compareCampaign(
      unlinked,
      await readStripeState(stripe, unlinked),
    );
    expect(orphan).toContainEqual(
      expect.objectContaining({
        kind: "transfer_missing_in_db",
        entityId: transfer.id,
      }),
    );
  });
});
