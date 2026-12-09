import { describe, expect, it } from "vitest";
import {
  draftForPayout,
  finalizeForPayout,
} from "@/features/self-billed-invoices/issue-for-payout";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import { payout } from "../payouts/scenario";
import { fake } from "../stripe";
import { failedIssuance, selfBilledInvoices } from "./scenario";

/** A payout whose transfer is linked and whose invoice a script will draft for review. */
async function linkedPayout() {
  const scenario = await failedIssuance();
  await prisma.payout.update({
    where: { id: scenario.payoutId },
    data: { selfBillingStatus: "pending" },
  });
  return scenario;
}

describe("drafting a self-billed invoice for review, then finalizing it", () => {
  it("stops at a draft on the creator's account and leaves the payout pending", async () => {
    const scenario = await linkedPayout();

    const result = await draftForPayout({ payoutId: scenario.payoutId });

    const [invoice] = selfBilledInvoices(scenario.payoutId);
    expect(result).toEqual({
      stripeInvoiceId: invoice.id,
      transferId: scenario.transferId,
    });
    expect(invoice).toMatchObject({ status: "draft", number: null });
    expect(fake.services.requests(STRIPE_ROUTES.finalizeInvoice)).toEqual([]);
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBillingStatus: "pending",
      selfBilledInvoice: expect.objectContaining({
        stripeInvoiceId: invoice.id,
        stripeInvoiceStatus: "draft",
        stripeInvoiceNumber: null,
        stripeInvoiceAmount: 50_000,
      }),
    });
  });

  it("finalizes and pays the reviewed draft, issues the payout and tags the transfer", async () => {
    const scenario = await linkedPayout();
    await draftForPayout({ payoutId: scenario.payoutId });

    const result = await finalizeForPayout({ payoutId: scenario.payoutId });

    const [invoice] = selfBilledInvoices(scenario.payoutId);
    expect(result).toEqual({
      stripeInvoiceId: invoice.id,
      transferId: scenario.transferId,
    });
    expect(invoice).toMatchObject({ status: "paid", paid_out_of_band: true });
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBillingStatus: "issued",
      selfBilledInvoice: expect.objectContaining({
        stripeInvoiceStatus: "paid",
        stripeInvoiceNumber: invoice.number,
      }),
    });
    expect(
      fake.services.stripe.store.transfers.get(scenario.transferId)?.metadata,
    ).toMatchObject({ self_billed_invoice_id: invoice.id });
  });

  it("drafts with the VAT treatment the caller names over the one stored on the payout", async () => {
    const scenario = await linkedPayout();
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { vatTreatmentOverride: "nl_vat_inclusive" },
    });

    await draftForPayout({
      payoutId: scenario.payoutId,
      vatTreatment: "reverse_charge",
    });

    const [invoice] = selfBilledInvoices(scenario.payoutId);
    expect(invoice.metadata.vat_treatment).toBe("reverse_charge");
  });

  it("drafts one invoice when run twice", async () => {
    const scenario = await linkedPayout();

    const first = await draftForPayout({ payoutId: scenario.payoutId });
    const second = await draftForPayout({ payoutId: scenario.payoutId });

    expect(second).toEqual(first);
    expect(selfBilledInvoices(scenario.payoutId)).toHaveLength(1);
    expect(fake.services.requests(STRIPE_ROUTES.createInvoice)).toHaveLength(1);
  });

  it("sends nothing more when an issued invoice is finalized again", async () => {
    const scenario = await linkedPayout();
    await draftForPayout({ payoutId: scenario.payoutId });
    await finalizeForPayout({ payoutId: scenario.payoutId });
    fake.services.clearTraffic();

    await finalizeForPayout({ payoutId: scenario.payoutId });

    expect(
      fake.services
        .requests()
        .filter((request) => request.path.startsWith("/v1/invoices")),
    ).toEqual([]);
  });

  it("refuses to finalize a payout that has no draft", async () => {
    const scenario = await linkedPayout();

    await expect(
      finalizeForPayout({ payoutId: scenario.payoutId }),
    ).rejects.toThrow(
      `Payout ${scenario.payoutId} has no self-billed invoice draft`,
    );
    expect(fake.services.requests()).toEqual([]);
  });

  it("refuses to draft or finalize for a payout without a transfer", async () => {
    const scenario = await linkedPayout();
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { stripeTransferId: null },
    });

    await expect(
      draftForPayout({ payoutId: scenario.payoutId }),
    ).rejects.toThrow(/has no stripeTransferId/);
    await expect(
      finalizeForPayout({ payoutId: scenario.payoutId }),
    ).rejects.toThrow(/has no stripeTransferId/);
    expect(fake.services.requests()).toEqual([]);
  });

  it("refuses to draft or finalize a payout that does not exist", async () => {
    const payoutId = "6b0000000000000000000000";

    await expect(draftForPayout({ payoutId })).rejects.toThrow(
      `Payout ${payoutId} not found`,
    );
    await expect(finalizeForPayout({ payoutId })).rejects.toThrow(
      `Payout ${payoutId} not found`,
    );
  });

  it("refuses to draft for a creator without a Stripe account, before any Stripe call", async () => {
    const scenario = await linkedPayout();
    await prisma.creator.update({
      where: { id: scenario.creator.creatorId },
      data: { stripeAccountId: null },
    });

    await expect(
      draftForPayout({ payoutId: scenario.payoutId }),
    ).rejects.toThrow(
      `Payout ${scenario.payoutId} creator has no stripeAccountId`,
    );
    expect(fake.services.requests()).toEqual([]);
  });

  it("refuses to draft while the platform has no billing details, before any Stripe call", async () => {
    const scenario = await linkedPayout();
    await prisma.platform.deleteMany();

    await expect(
      draftForPayout({ payoutId: scenario.payoutId }),
    ).rejects.toThrow(
      "Platform settings missing; cannot issue self-billed invoice",
    );
    expect(fake.services.requests()).toEqual([]);
  });

  it("names the transfer when Stripe cannot give the creator's settlement, and stores nothing", async () => {
    const scenario = await linkedPayout();
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { creatorCurrencyAmount: null, creatorCurrency: null },
    });
    const before = await payout(scenario.payoutId);
    await fake.client.failNext(STRIPE_ROUTES.getTransfer, { status: 400 });

    await expect(
      draftForPayout({ payoutId: scenario.payoutId }),
    ).rejects.toThrow(
      `Payout ${scenario.payoutId} is missing creator-side settlement amount/currency; could not read the creator settlement from Stripe transfer ${scenario.transferId}`,
    );
    const { updatedAt: _a, ...after } = await payout(scenario.payoutId);
    const { updatedAt: _b, ...expected } = before;
    expect(after).toEqual(expected);
    expect(fake.services.requests(STRIPE_ROUTES.createInvoice)).toEqual([]);
  });
});
