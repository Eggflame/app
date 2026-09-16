import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");

import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";
import {
  createBuyerInvoiceItem,
  createDraftSelfBilledInvoice,
  ensureNlVatTaxRate,
  finalizeSelfBilledInvoice,
  paySelfBilledInvoiceOutOfBand,
} from "./stripe";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createBuyerInvoiceItem", () => {
  it("creates the pending invoice item on the connected account with the idempotency key", async () => {
    resolve(stripe.invoiceItems.create, {});

    await createBuyerInvoiceItem({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      amountCents: 50_000,
      currency: "eur",
      description: "Reel post",
      idempotencyKey: "payout-po_1-invoice-item",
    });

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      {
        customer: "cus_1",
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

  it("applies the given tax rates to the item", async () => {
    resolve(stripe.invoiceItems.create, {});

    await createBuyerInvoiceItem({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      amountCents: 151_506,
      currency: "eur",
      description: "Reel post",
      taxRateIds: ["txr_nl"],
      idempotencyKey: "k",
    });

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      expect.objectContaining({ tax_rates: ["txr_nl"] }),
      expect.anything(),
    );
  });

  it("sends no tax_rates when the list is empty", async () => {
    resolve(stripe.invoiceItems.create, {});

    await createBuyerInvoiceItem({
      stripeAccountId: "acct_1",
      customerId: "cus_1",
      amountCents: 1,
      currency: "eur",
      description: "x",
      taxRateIds: [],
      idempotencyKey: "k",
    });

    expect(stripe.invoiceItems.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ tax_rates: expect.anything() }),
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
        amountCents: 1,
        currency: "eur",
        description: "x",
        idempotencyKey: "k",
      }),
    ).toBeUndefined();
  });
});

describe("createDraftSelfBilledInvoice", () => {
  it("creates a manual-send draft that includes pending items and self-issues, without on_behalf_of", async () => {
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
        pending_invoice_items_behavior: "include",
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

describe("ensureNlVatTaxRate", () => {
  it("returns the existing rate tagged nl_vat with the matching inclusive flag", async () => {
    resolve(stripe.taxRates.list, {
      data: [
        { id: "txr_theirs", metadata: {} },
        { id: "txr_ours", metadata: { role: "nl_vat" } },
      ],
    });

    const id = await ensureNlVatTaxRate({
      stripeAccountId: "acct_1",
      inclusive: true,
    });

    expect(id).toBe("txr_ours");
    expect(stripe.taxRates.list).toHaveBeenCalledWith(
      { active: true, inclusive: true, limit: 100 },
      { stripeAccount: "acct_1" },
    );
    expect(stripe.taxRates.create).not.toHaveBeenCalled();
  });

  it("creates the 21% BTW rate on the connected account when none is tagged", async () => {
    resolve(stripe.taxRates.list, {
      data: [{ id: "txr_theirs", metadata: {} }],
    });
    resolve(stripe.taxRates.create, { id: "txr_new" });

    const id = await ensureNlVatTaxRate({
      stripeAccountId: "acct_1",
      inclusive: false,
    });

    expect(id).toBe("txr_new");
    expect(stripe.taxRates.create).toHaveBeenCalledWith(
      {
        display_name: "BTW",
        percentage: 21,
        inclusive: false,
        country: "NL",
        tax_type: "vat",
        metadata: { role: "nl_vat" },
      },
      {
        stripeAccount: "acct_1",
        idempotencyKey: "tax-rate-acct_1-nl-vat-exclusive",
      },
    );
  });
});
