import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");

import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";
import {
  createBuyerInvoiceItem,
  createDraftSelfBilledInvoice,
  finalizeSelfBilledInvoice,
  paySelfBilledInvoiceOutOfBand,
} from "./stripe";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createBuyerInvoiceItem", () => {
  it("creates the invoice item attached to the draft on the connected account with a lowercased currency", async () => {
    resolve(stripe.invoiceItems.create, {});

    await createBuyerInvoiceItem({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      lineItem: {
        description: "Reel post",
        amountCents: 50_000,
        currency: "EUR",
      },
      invoiceId: "in_1",
      idempotencyKey: "payout-po_1-invoice-item",
    });

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      {
        customer: "cus_1",
        invoice: "in_1",
        currency: "eur",
        amount: 50_000,
        description: "Reel post",
      },
      {
        stripeAccount: "acct_1",
        idempotencyKey: "payout-po_1-invoice-item",
      },
    );
  });

  it("applies the tax rate to the item when given", async () => {
    resolve(stripe.invoiceItems.create, {});

    await createBuyerInvoiceItem({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      lineItem: {
        description: "Reel post",
        amountCents: 151_506,
        currency: "eur",
      },
      taxRateId: "txr_nl",
      invoiceId: "in_1",
      idempotencyKey: "k",
    });

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      expect.objectContaining({ tax_rates: ["txr_nl"] }),
      expect.anything(),
    );
  });

  it("resolves to undefined rather than the Stripe item", async () => {
    resolve(stripe.invoiceItems.create, {
      id: "ii_1",
    });

    expect(
      await createBuyerInvoiceItem({
        stripeAccountId: "acct_1",
        customerId: "cus_1",
        lineItem: { description: "x", amountCents: 1, currency: "eur" },
        invoiceId: "in_1",
        idempotencyKey: "k",
      }),
    ).toBeUndefined();
  });
});

describe("createDraftSelfBilledInvoice", () => {
  it("creates a manual-send draft that excludes pending items and self-issues, without on_behalf_of", async () => {
    resolve(stripe.invoices.create, {
      id: "in_1",
    });

    const result = await createDraftSelfBilledInvoice({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      currency: "eur",
      footer: "Self-billed invoice",
      metadata: { payout_id: "po_1" },
      idempotencyKey: "payout-po_1-invoice",
    });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      {
        customer: "cus_1",
        currency: "eur",
        collection_method: "send_invoice",
        days_until_due: 30,
        auto_advance: false,
        pending_invoice_items_behavior: "exclude",
        footer: "Self-billed invoice",
        issuer: { type: "self" },
        metadata: { payout_id: "po_1" },
      },
      {
        stripeAccount: "acct_1",
        idempotencyKey: "payout-po_1-invoice",
      },
    );
    expect(result).toEqual({ id: "in_1" });
  });

  it("prints line amounts without tax on the PDF when asked", async () => {
    resolve(stripe.invoices.create, { id: "in_1" });

    await createDraftSelfBilledInvoice({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      currency: "eur",
      footer: "Self-billed invoice",
      amountTaxDisplay: "exclude_tax",
      metadata: { payout_id: "po_1" },
      idempotencyKey: "payout-po_1-invoice",
    });

    expect(stripe.invoices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        rendering: { amount_tax_display: "exclude_tax" },
      }),
      {
        stripeAccount: "acct_1",
        idempotencyKey: "payout-po_1-invoice",
      },
    );
  });

  it("propagates Stripe errors", async () => {
    vi.mocked(stripe.invoices.create).mockRejectedValue(
      new Error("stripe down"),
    );

    await expect(
      createDraftSelfBilledInvoice({
        stripeAccountId: "acct_1",
        customerId: "cus_1",
        currency: "eur",
        footer: "",
        metadata: {},
        idempotencyKey: "k",
      }),
    ).rejects.toThrow("stripe down");
  });
});

describe("finalizeSelfBilledInvoice", () => {
  it("finalizes with empty params on the connected account", async () => {
    resolve(stripe.invoices.finalizeInvoice, {
      id: "in_1",
      status: "open",
    });

    const result = await finalizeSelfBilledInvoice({
      stripeAccountId: "acct_1",
      invoiceId: "in_1",
      idempotencyKey: "payout-po_1-invoice-finalize",
    });

    expect(stripe.invoices.finalizeInvoice).toHaveBeenCalledWith(
      "in_1",
      {},
      {
        stripeAccount: "acct_1",
        idempotencyKey: "payout-po_1-invoice-finalize",
      },
    );
    expect(result).toEqual({ id: "in_1", status: "open" });
  });
});

describe("paySelfBilledInvoiceOutOfBand", () => {
  it("marks the invoice paid out of band on the connected account", async () => {
    resolve(stripe.invoices.pay, {
      id: "in_1",
      status: "paid",
    });

    const result = await paySelfBilledInvoiceOutOfBand({
      stripeAccountId: "acct_1",
      invoiceId: "in_1",
      idempotencyKey: "payout-po_1-invoice-pay",
    });

    expect(stripe.invoices.pay).toHaveBeenCalledWith(
      "in_1",
      { paid_out_of_band: true },
      {
        stripeAccount: "acct_1",
        idempotencyKey: "payout-po_1-invoice-pay",
      },
    );
    expect(result).toEqual({ id: "in_1", status: "paid" });
  });
});
