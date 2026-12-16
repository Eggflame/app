import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

vi.mock("@/features/invoices/sync", () => ({
  syncInvoiceFromStripe: vi.fn(),
}));

vi.mock("@/features/invoices/webhooks", () => ({
  handleInvoicePaid: vi.fn(),
  handleInvoiceSent: vi.fn(),
  handleInvoiceDeleted: vi.fn(),
  handleInvoiceVoided: vi.fn(),
}));

vi.mock("@/features/invoices/adjustments", () => ({
  handleChargeRefunded: vi.fn(),
  handleCreditNoteChanged: vi.fn(),
}));

vi.mock("@/features/payouts/webhooks", () => ({
  handleTransferReversed: vi.fn(),
  handleTransferUpdate: vi.fn(),
}));

vi.mock("@/features/brands/webhooks", () => ({
  handleBrandCustomerUpdated: vi.fn(),
  handleBrandCustomerTaxIdChanged: vi.fn(),
}));

import { handleBrandCustomerUpdated } from "@/features/brands/webhooks";
import {
  handleChargeRefunded,
  handleCreditNoteChanged,
} from "@/features/invoices/adjustments";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import {
  handleInvoiceDeleted,
  handleInvoicePaid,
  handleInvoiceSent,
  handleInvoiceVoided,
} from "@/features/invoices/webhooks";
import {
  handleTransferReversed,
  handleTransferUpdate,
} from "@/features/payouts/webhooks";
import { stripe } from "@/lib/stripe";
import { POST } from "./route";

// The platform endpoint should be subscribed to exactly these invoice event
// types (invoice.deleted, invoice.paid, invoice.sent and invoice.voided route
// to their own handlers, not the shared sync).
const SYNCED_INVOICE_TYPES = [
  "invoice.finalized",
  "invoice.marked_uncollectible",
  "invoice.updated",
];

function makeRequest(): Request {
  return new Request("https://example.com/api/stripe/webhook", {
    method: "POST",
    headers: new Headers({ "stripe-signature": "ok" }),
    body: "{}",
  });
}

function eventOf(type: string, object: Record<string, unknown>): Stripe.Event {
  return {
    id: "evt_test",
    type,
    account: null,
    data: { object },
  } as unknown as Stripe.Event;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.STRIPE_PLATFORM_WEBHOOK_SECRET = "whsec_platform_test";
});

describe("POST /api/stripe/webhook", () => {
  it.each(SYNCED_INVOICE_TYPES)(
    "routes %s to syncInvoiceFromStripe with the invoice id",
    async (type) => {
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
        eventOf(type, { id: "in_1" }) as never,
      );

      const res = await POST(makeRequest());

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ received: true });
      expect(syncInvoiceFromStripe).toHaveBeenCalledTimes(1);
      expect(syncInvoiceFromStripe).toHaveBeenCalledWith("in_1");
      expect(handleInvoicePaid).not.toHaveBeenCalled();
      expect(handleInvoiceDeleted).not.toHaveBeenCalled();
    },
  );

  it("routes invoice.paid to handleInvoicePaid with the invoice id", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("invoice.paid", { id: "in_2" }) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handleInvoicePaid).toHaveBeenCalledTimes(1);
    expect(handleInvoicePaid).toHaveBeenCalledWith("in_2");
    expect(syncInvoiceFromStripe).not.toHaveBeenCalled();
  });

  it("routes invoice.sent to handleInvoiceSent with the invoice id", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("invoice.sent", { id: "in_3" }) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(handleInvoiceSent).toHaveBeenCalledWith("in_3");
    expect(syncInvoiceFromStripe).not.toHaveBeenCalled();
  });

  it("routes invoice.voided to handleInvoiceVoided with the invoice id, not the sync handler", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("invoice.voided", { id: "in_5" }) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handleInvoiceVoided).toHaveBeenCalledTimes(1);
    expect(handleInvoiceVoided).toHaveBeenCalledWith("in_5");
    expect(syncInvoiceFromStripe).not.toHaveBeenCalled();
  });

  it("routes invoice.deleted to handleInvoiceDeleted with the invoice id, not the sync handler", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("invoice.deleted", { id: "in_3" }) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handleInvoiceDeleted).toHaveBeenCalledTimes(1);
    expect(handleInvoiceDeleted).toHaveBeenCalledWith("in_3");
    expect(syncInvoiceFromStripe).not.toHaveBeenCalled();
    expect(handleInvoicePaid).not.toHaveBeenCalled();
  });

  it("returns 500 and does not swallow errors when the sync handler throws", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("invoice.updated", { id: "in_4" }) as never,
    );
    vi.mocked(syncInvoiceFromStripe).mockRejectedValue(
      new Error("Stripe is down"),
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(500);
  });

  it("still routes transfer.created to handleTransferUpdate", async () => {
    const transfer = { id: "tr_1" };
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("transfer.created", transfer) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(handleTransferUpdate).toHaveBeenCalledWith(transfer);
  });

  it("routes charge.refunded to handleChargeRefunded with the charge", async () => {
    const charge = { id: "ch_1", payment_intent: "pi_1" };
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("charge.refunded", charge) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(handleChargeRefunded).toHaveBeenCalledWith(charge);
  });

  it.each(["credit_note.created", "credit_note.voided"])(
    "routes %s to handleCreditNoteChanged with the credit note",
    async (type) => {
      const creditNote = { id: "cn_1", invoice: "in_1" };
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
        eventOf(type, creditNote) as never,
      );

      const res = await POST(makeRequest());

      expect(res.status).toBe(200);
      expect(handleCreditNoteChanged).toHaveBeenCalledWith(creditNote);
    },
  );

  it("routes transfer.reversed to handleTransferReversed with the transfer id", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("transfer.reversed", { id: "tr_1" }) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(handleTransferReversed).toHaveBeenCalledWith("tr_1");
  });

  it("still routes customer.updated to handleBrandCustomerUpdated", async () => {
    const customer = { id: "cus_1" };
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("customer.updated", customer) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(handleBrandCustomerUpdated).toHaveBeenCalledWith(customer);
  });

  it("acknowledges an unsubscribed event type (200) without processing", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      eventOf("invoice.payment_failed", { id: "in_5" }) as never,
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(syncInvoiceFromStripe).not.toHaveBeenCalled();
  });
});
