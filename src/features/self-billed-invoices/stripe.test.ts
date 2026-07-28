import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe", () => ({
  stripe: {
    invoiceItems: { create: vi.fn() },
    invoices: { create: vi.fn(), finalizeInvoice: vi.fn(), pay: vi.fn() },
  },
}));

import { stripe } from "@/lib/stripe";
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
  it("creates the pending invoice item on the connected account with the idempotency key", async () => {
    vi.mocked(stripe.invoiceItems.create).mockResolvedValue({} as never);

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

  it("resolves to undefined rather than the Stripe item", async () => {
    vi.mocked(stripe.invoiceItems.create).mockResolvedValue({
      id: "ii_1",
    } as never);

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
    vi.mocked(stripe.invoices.create).mockResolvedValue({
      id: "in_1",
    } as never);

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
    vi.mocked(stripe.invoices.finalizeInvoice).mockResolvedValue({
      id: "in_1",
      status: "open",
    } as never);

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
    vi.mocked(stripe.invoices.pay).mockResolvedValue({
      id: "in_1",
      status: "paid",
    } as never);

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
