import { describe, expect, it } from "vitest";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions/admin-retry";
import { STRIPE_ROUTES } from "../../fakes";
import { prisma } from "../../helpers/db";
import {
  deliverWebhook,
  payout,
  releasablePayout,
} from "../payouts/scenario";
import { fake } from "../stripe";
import { failedIssuance, selfBilledInvoices } from "./scenario";

const SELF_BILLING_FOOTER =
  "Self-billing. Invoice issued by the customer on behalf of the supplier.";

const retry = (payoutId: string) =>
  adminRetrySelfBilledInvoiceAction({ payoutId });

function itemTaxRates(invoiceId: string) {
  const { invoiceItems, taxRates } = fake.services.stripe.store;
  return [...invoiceItems.values()]
    .filter((item) => item.invoice === invoiceId)
    .flatMap((item) => item.tax_rates.map((id) => taxRates.get(id)));
}

function issuanceRequests() {
  return fake.services
    .requests()
    .filter((request) => request.path.startsWith("/v1/invoice"));
}

async function reverseTransfer(transferId: string, share: number) {
  const transfer = fake.services.stripe.store.transfers.get(transferId);
  if (!transfer) throw new Error(`No transfer ${transferId}`);
  await fake.client.reverseTransfer(
    transferId,
    Math.round(transfer.amount * share),
  );
  await deliverWebhook("transfer.reversed", {
    object: "transfer",
    ...fake.services.stripe.store.transfers.get(transferId),
  });
  fake.services.clearTraffic();
}

async function payoutState(payoutId: string) {
  const { updatedAt: _updatedAt, ...state } = await payout(payoutId);
  return state;
}

describe("retrying a self-billed invoice", () => {
  it("issues it on the creator's account, pays it out of band and tags the transfer", async () => {
    const scenario = await failedIssuance();

    const result = await retry(scenario.payoutId);

    expect(result).toEqual({
      data: { payoutId: scenario.payoutId, status: "issued" },
    });
    const [invoice] = selfBilledInvoices(scenario.payoutId);
    expect(invoice).toMatchObject({
      status: "paid",
      paid_out_of_band: true,
      currency: "eur",
      collection_method: "send_invoice",
      auto_advance: false,
      footer: SELF_BILLING_FOOTER,
      metadata: {
        payout_id: scenario.payoutId,
        campaign_id: scenario.campaign.campaignId,
        creator_id: scenario.creator.creatorId,
        vat_treatment: "none",
      },
    });
    expect(issuanceRequests()).toEqual([
      expect.objectContaining({
        path: "/v1/invoices",
        stripeAccount: scenario.stripeAccountId,
        idempotencyKey: `payout-${scenario.payoutId}-invoice`,
        input: expect.objectContaining({
          days_until_due: "30",
          pending_invoice_items_behavior: "exclude",
          issuer: { type: "self" },
        }),
      }),
      expect.objectContaining({
        path: "/v1/invoiceitems",
        stripeAccount: scenario.stripeAccountId,
        idempotencyKey: `payout-${scenario.payoutId}-invoice-item`,
        input: expect.objectContaining({
          invoice: invoice.id,
          amount: "50000",
          currency: "eur",
          description: expect.stringContaining(scenario.campaign.name),
        }),
      }),
      expect.objectContaining({
        path: `/v1/invoices/${invoice.id}/finalize`,
        stripeAccount: scenario.stripeAccountId,
        idempotencyKey: `payout-${scenario.payoutId}-invoice-finalize`,
      }),
      expect.objectContaining({
        path: `/v1/invoices/${invoice.id}/pay`,
        stripeAccount: scenario.stripeAccountId,
        idempotencyKey: `payout-${scenario.payoutId}-invoice-pay`,
        input: expect.objectContaining({ paid_out_of_band: "true" }),
      }),
    ]);
    expect(issuanceRequests()[0]?.input).not.toHaveProperty("on_behalf_of");
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBillingStatus: "issued",
      stripeTransferId: scenario.transferId,
      selfBilledInvoice: {
        id: expect.any(String),
        payoutId: scenario.payoutId,
        campaignId: scenario.campaign.campaignId,
        creatorId: scenario.creator.creatorId,
        stripeInvoiceId: invoice.id,
        stripeAccountId: scenario.stripeAccountId,
        stripeInvoiceNumber: invoice.number,
        stripeInvoiceStatus: "paid",
        stripeInvoiceAmount: 50_000,
        stripeInvoiceCurrency: "eur",
        stripeInvoiceHostedUrl: expect.stringContaining(invoice.id),
        stripeInvoicePdf: expect.stringContaining(invoice.id),
        stripeInvoicePaidAt: expect.any(Date),
        stripeInvoiceTax: 0,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
      },
    });
    expect(
      fake.services.stripe.store.transfers.get(scenario.transferId)?.metadata,
    ).toMatchObject({
      self_billed_invoice_id: invoice.id,
      self_billed_invoice_account: scenario.stripeAccountId,
    });
  });

  it.each([
    ["both", { creatorCurrencyAmount: null, creatorCurrency: null }],
    ["its amount", { creatorCurrencyAmount: null }],
    ["its currency", { creatorCurrency: null }],
  ])(
    "reads the creator's settlement from the transfer when the payout lost %s",
    async (_lost, data) => {
      const scenario = await failedIssuance();
      await prisma.payout.update({ where: { id: scenario.payoutId }, data });

      await retry(scenario.payoutId);

      expect(await payout(scenario.payoutId)).toMatchObject({
        creatorCurrencyAmount: 50_000,
        creatorCurrency: "eur",
        selfBillingStatus: "issued",
        selfBilledInvoice: expect.objectContaining({
          stripeInvoiceAmount: 50_000,
        }),
      });
    },
  );

  it("issues with the VAT treatment stored on the payout, so the total equals the transfer", async () => {
    const scenario = await failedIssuance();
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { vatTreatmentOverride: "nl_vat_inclusive" },
    });

    await retry(scenario.payoutId);

    const [invoice] = selfBilledInvoices(scenario.payoutId);
    expect(invoice.metadata.vat_treatment).toBe("nl_vat_inclusive");
    expect(invoice.amount_tax_display).toBe("exclude_tax");
    expect(invoice.footer).toBe(SELF_BILLING_FOOTER);
    expect(itemTaxRates(invoice.id)).toEqual([
      expect.objectContaining({ percentage: 21, inclusive: true }),
    ]);
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBilledInvoice: expect.objectContaining({
        stripeInvoiceAmount: 50_000,
        stripeInvoiceTax: 8_678,
      }),
    });
  });

  it.each([50_000, 12_345, 3, 9])(
    "issues %i cents to a Dutch VAT-registered creator with the VAT inside, so the total equals the transfer",
    async (amountCents) => {
      const scenario = await failedIssuance({
        amountCents,
        creator: { taxCountry: "NL", taxIdTypes: ["eu_vat"] },
      });

      await retry(scenario.payoutId);

      const released = await payout(scenario.payoutId);
      const [invoice] = selfBilledInvoices(scenario.payoutId);
      expect(invoice.metadata.vat_treatment).toBe("nl_vat");
      expect(itemTaxRates(invoice.id)).toEqual([
        expect.objectContaining({ percentage: 21, inclusive: true }),
      ]);
      expect(released.selfBilledInvoice).toMatchObject({
        stripeInvoiceAmount: released.stripeTransferAmount,
        stripeInvoiceTax: Math.round(
          ((released.stripeTransferAmount ?? 0) * 21) / 121,
        ),
      });
    },
  );

  it("creates the Dutch VAT rate on the creator's account under a per-creator key when the account has none", async () => {
    const scenario = await failedIssuance({
      creator: { taxCountry: "NL", taxIdTypes: ["eu_vat"] },
    });
    fake.services.stripe.store.taxRates.clear();

    await retry(scenario.payoutId);

    expect(fake.services.requests(STRIPE_ROUTES.createTaxRate)).toEqual([
      expect.objectContaining({
        stripeAccount: scenario.stripeAccountId,
        idempotencyKey: `creator-${scenario.creator.creatorId}-nl-vat-tax-rate`,
      }),
    ]);
  });

  it("prints the reverse charge statement for an EU business outside the Netherlands", async () => {
    const scenario = await failedIssuance({
      creator: { taxCountry: "DE", taxIdTypes: ["eu_vat"] },
    });

    await retry(scenario.payoutId);

    const [invoice] = selfBilledInvoices(scenario.payoutId);
    expect(invoice.metadata.vat_treatment).toBe("reverse_charge");
    expect(invoice.footer).toContain(SELF_BILLING_FOOTER);
    expect(invoice.footer).not.toBe(SELF_BILLING_FOOTER);
    expect(invoice.default_tax_rates).toEqual([]);
  });

  it("keeps the payout issued when Stripe refuses to tag the transfer", async () => {
    const scenario = await failedIssuance();
    await fake.client.failNext(STRIPE_ROUTES.updateTransfer, { status: 400 });

    const result = await retry(scenario.payoutId);

    expect(result?.data?.status).toBe("issued");
    expect((await payout(scenario.payoutId)).selfBillingStatus).toBe("issued");
  });

  it("a retry is refused when Stripe fully reversed the transfer", async () => {
    const scenario = await failedIssuance();
    await reverseTransfer(scenario.transferId, 1);
    const before = await payoutState(scenario.payoutId);

    expect(await retry(scenario.payoutId)).toEqual({
      serverError:
        "Cannot retry: Stripe reversed this transfer, so no self-billed invoice is due",
    });
    expect(fake.services.requests()).toEqual([]);
    expect(selfBilledInvoices(scenario.payoutId)).toEqual([]);
    expect(
      await prisma.selfBilledInvoice.count({
        where: { payoutId: scenario.payoutId },
      }),
    ).toBe(0);
    expect(await payoutState(scenario.payoutId)).toEqual(before);
    expect(before.selfBillingStatus).toBe("failed");
  });

  it("a retry still issues the invoice when the transfer is only partly reversed", async () => {
    const scenario = await failedIssuance();
    await reverseTransfer(scenario.transferId, 0.4);

    expect(await retry(scenario.payoutId)).toEqual({
      data: { payoutId: scenario.payoutId, status: "issued" },
    });
    expect(selfBilledInvoices(scenario.payoutId)).toHaveLength(1);
    expect((await payout(scenario.payoutId)).selfBillingStatus).toBe("issued");
  });

  it("a retry never creates a second transfer", async () => {
    const scenario = await failedIssuance();
    const transfers = [...fake.services.stripe.store.transfers.keys()];

    await retry(scenario.payoutId);

    expect([...fake.services.stripe.store.transfers.keys()]).toEqual(transfers);
    expect(
      fake.services
        .requests()
        .filter(
          (request) =>
            request.method === "POST" && request.path === "/v1/transfers",
        ),
    ).toEqual([]);
    expect((await payout(scenario.payoutId)).stripeTransferId).toBe(
      scenario.transferId,
    );
  });

  it("refuses a payout that does not exist", async () => {
    expect(await retry("6b0000000000000000000000")).toEqual({
      serverError: "Payout not found",
    });
  });

  it("refuses an empty payout id before it reads anything", async () => {
    const result = await retry("");

    expect(result?.validationErrors).toBeDefined();
    expect(fake.services.requests()).toEqual([]);
  });

  it("refuses a payout with no transfer, so it never sends one", async () => {
    const scenario = await releasablePayout();
    await prisma.payout.update({
      where: { id: scenario.payoutId },
      data: { selfBillingStatus: "failed" },
    });

    expect(await retry(scenario.payoutId)).toEqual({
      serverError: "Cannot retry: this payout has no successful Transfer yet",
    });
    expect(fake.services.requests()).toEqual([]);
  });

  it.each(["pending", "issued"] as const)(
    "refuses a payout whose self-billing is %s",
    async (status) => {
      const scenario = await failedIssuance();
      await prisma.payout.update({
        where: { id: scenario.payoutId },
        data: { selfBillingStatus: status },
      });

      expect(await retry(scenario.payoutId)).toEqual({
        serverError: `Cannot retry: self-billing status is "${status}", not "failed"`,
      });
      expect(issuanceRequests()).toEqual([]);
    },
  );

  it("keeps the payout failed when the platform has no billing details, before any Stripe call", async () => {
    const scenario = await failedIssuance();
    const before = await payoutState(scenario.payoutId);
    await prisma.platform.deleteMany();

    const result = await retry(scenario.payoutId);

    expect(result?.serverError).toMatch(/^Retry failed/);
    expect(fake.services.requests()).toEqual([]);
    expect(await payoutState(scenario.payoutId)).toEqual(before);
  });

  it("finishes the draft Stripe already holds when finalizing failed, without a second invoice", async () => {
    const scenario = await failedIssuance();
    await fake.client.failNext(STRIPE_ROUTES.finalizeInvoice, { status: 400 });

    const failed = await retry(scenario.payoutId);
    const draft = await prisma.selfBilledInvoice.findUniqueOrThrow({
      where: { payoutId: scenario.payoutId },
    });
    const retried = await retry(scenario.payoutId);

    expect(failed?.serverError).toMatch(/^Retry failed/);
    expect(draft.stripeInvoiceStatus).toBe("draft");
    expect(retried?.data?.status).toBe("issued");
    const invoices = selfBilledInvoices(scenario.payoutId);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      id: draft.stripeInvoiceId,
      status: "paid",
    });
    expect(await payout(scenario.payoutId)).toMatchObject({
      selfBillingStatus: "issued",
      selfBilledInvoice: expect.objectContaining({
        id: draft.id,
        stripeInvoiceStatus: "paid",
      }),
    });
  });
});

describe("invariant: a Stripe failure leaves the database unchanged", () => {
  it("keeps the payout failed and retryable when Stripe refuses the invoice again", async () => {
    const scenario = await failedIssuance();
    const before = await payoutState(scenario.payoutId);
    await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });

    const result = await retry(scenario.payoutId);

    expect(result).toEqual({
      serverError:
        "Retry failed: the self-billed invoice could not be issued. Check Stripe and try again.",
    });
    expect(fake.services.requests(STRIPE_ROUTES.createInvoice)).toEqual([
      expect.objectContaining({ injectedFailure: true }),
    ]);
    expect(await payoutState(scenario.payoutId)).toEqual(before);
    expect(await prisma.selfBilledInvoice.count()).toBe(0);
  });
});
