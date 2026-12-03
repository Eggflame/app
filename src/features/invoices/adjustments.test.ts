import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

vi.mock("@/features/notifications/admin", () => ({
  emitAdminEvent: vi.fn(),
}));

import {
  handleChargeRefunded,
  handleCreditNoteChanged,
} from "@/features/invoices/adjustments";
import { emitAdminEvent } from "@/features/notifications/admin";
import { logger } from "@/lib/logger";
import { db } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { resolve } from "@/test/helpers";

function storedInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv_1",
    stripeInvoiceId: "in_1",
    stripeInvoiceNumber: "INV-0001",
    campaignId: "cmp_1",
    currency: "EUR",
    amountRefunded: null,
    amountCredited: null,
    campaign: { id: "cmp_1", name: "Spring Drop" },
    ...overrides,
  };
}

function stripeSide({
  chargeRefunded = 0,
  postPaymentCredit = 0,
  prePaymentCredit = 0,
}: {
  chargeRefunded?: number;
  postPaymentCredit?: number;
  prePaymentCredit?: number;
} = {}) {
  resolve(stripe.invoices.retrieve, {
    id: "in_1",
    post_payment_credit_notes_amount: postPaymentCredit,
    pre_payment_credit_notes_amount: prePaymentCredit,
    payments: {
      data: [
        {
          is_default: true,
          status: "paid",
          payment: {
            type: "payment_intent",
            payment_intent: { id: "pi_1", latest_charge: "ch_1" },
          },
        },
      ],
    },
  });
  resolve(stripe.charges.retrieve, {
    id: "ch_1",
    amount: 120_000,
    amount_refunded: chargeRefunded,
  });
  resolve(stripe.invoicePayments.list, { data: [{ invoice: "in_1" }] });
}

function chargeEvent(overrides: Record<string, unknown> = {}): Stripe.Charge {
  return {
    id: "ch_1",
    amount: 120_000,
    amount_refunded: 1,
    payment_intent: "pi_1",
    ...overrides,
  } as unknown as Stripe.Charge;
}

function creditNoteEvent(
  overrides: Record<string, unknown> = {},
): Stripe.CreditNote {
  return {
    id: "cn_1",
    invoice: "in_1",
    ...overrides,
  } as unknown as Stripe.CreditNote;
}

describe("handleChargeRefunded", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.invoice.update, { id: "inv_1" });
  });

  it("finds the invoice through the charge's payment intent", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide({ chargeRefunded: 25_000 });

    await handleChargeRefunded(chargeEvent());

    expect(stripe.invoicePayments.list).toHaveBeenCalledWith({
      payment: { type: "payment_intent", payment_intent: "pi_1" },
      limit: 1,
    });
    expect(db.invoice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeInvoiceId: "in_1" } }),
    );
  });

  it("writes the refunded amount re-read from Stripe, not the event payload", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide({ chargeRefunded: 25_000 });

    await handleChargeRefunded(chargeEvent({ amount_refunded: 1 }));

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: { amountRefunded: 25_000, amountCredited: 0 },
    });
  });

  it("writes the credited amount as pre plus post payment credit notes", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide({ postPaymentCredit: 10_000, prePaymentCredit: 2_500 });

    await handleChargeRefunded(chargeEvent());

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: { amountRefunded: 0, amountCredited: 12_500 },
    });
  });

  it("notifies admins with the campaign link when the refund is new", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide({ chargeRefunded: 25_000 });

    await handleChargeRefunded(chargeEvent());

    expect(emitAdminEvent).toHaveBeenCalledTimes(1);
    expect(emitAdminEvent).toHaveBeenCalledWith({
      type: "generic",
      title: "Brand invoice refunded for Spring Drop",
      body: expect.stringContaining("€250.00"),
      entity: "campaign",
      entityId: "cmp_1",
    });
  });

  it("notifies again when a further refund raises the total", async () => {
    resolve(db.invoice.findUnique, storedInvoice({ amountRefunded: 25_000 }));
    stripeSide({ chargeRefunded: 40_000 });

    await handleChargeRefunded(chargeEvent());

    expect(db.invoice.update).toHaveBeenCalledTimes(1);
    expect(emitAdminEvent).toHaveBeenCalledTimes(1);
  });

  it("does not write or notify when the stored values already match", async () => {
    resolve(
      db.invoice.findUnique,
      storedInvoice({ amountRefunded: 25_000, amountCredited: 0 }),
    );
    stripeSide({ chargeRefunded: 25_000 });

    await handleChargeRefunded(chargeEvent());

    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("stores zero for the first sync of an untouched invoice without notifying", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide();

    await handleChargeRefunded(chargeEvent());

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: { amountRefunded: 0, amountCredited: 0 },
    });
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("acknowledges a charge without a payment intent", async () => {
    await handleChargeRefunded(chargeEvent({ payment_intent: null }));

    expect(stripe.invoicePayments.list).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      { chargeId: "ch_1" },
      "Received charge.refunded without a payment intent",
    );
  });

  it("acknowledges a charge that pays no invoice", async () => {
    resolve(stripe.invoicePayments.list, { data: [] });

    await handleChargeRefunded(chargeEvent());

    expect(db.invoice.findUnique).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      { chargeId: "ch_1" },
      "Received charge.refunded for a charge that pays no invoice",
    );
  });

  it("acknowledges an invoice that is not ours", async () => {
    resolve(db.invoice.findUnique, null);
    resolve(stripe.invoicePayments.list, { data: [{ invoice: "in_other" }] });

    await handleChargeRefunded(chargeEvent());

    expect(stripe.invoices.retrieve).not.toHaveBeenCalled();
    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      { stripeInvoiceId: "in_other" },
      "Received refund or credit note event for unknown invoice",
    );
  });

  it("propagates a Stripe failure so Stripe retries", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    resolve(stripe.invoicePayments.list, { data: [{ invoice: "in_1" }] });
    vi.mocked(stripe.invoices.retrieve).mockRejectedValue(new Error("down"));

    await expect(handleChargeRefunded(chargeEvent())).rejects.toThrow();
    expect(db.invoice.update).not.toHaveBeenCalled();
  });
});

describe("handleCreditNoteChanged", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolve(db.invoice.update, { id: "inv_1" });
  });

  it("re-reads the credit note's invoice and writes the credited amount", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide({ postPaymentCredit: 30_000 });

    await handleCreditNoteChanged(creditNoteEvent());

    expect(stripe.invoicePayments.list).not.toHaveBeenCalled();
    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: { amountRefunded: 0, amountCredited: 30_000 },
    });
  });

  it("notifies admins with the campaign link when a credit note lands", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide({ postPaymentCredit: 30_000 });

    await handleCreditNoteChanged(creditNoteEvent());

    expect(emitAdminEvent).toHaveBeenCalledTimes(1);
    expect(emitAdminEvent).toHaveBeenCalledWith({
      type: "generic",
      title: "Brand invoice credited for Spring Drop",
      body: expect.stringContaining("€300.00"),
      entity: "campaign",
      entityId: "cmp_1",
    });
  });

  it("does not notify twice when Stripe redelivers the event", async () => {
    resolve(
      db.invoice.findUnique,
      storedInvoice({ amountRefunded: 0, amountCredited: 30_000 }),
    );
    stripeSide({ postPaymentCredit: 30_000 });

    await handleCreditNoteChanged(creditNoteEvent());

    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("writes the lowered amount without notifying when a credit note is voided", async () => {
    resolve(
      db.invoice.findUnique,
      storedInvoice({ amountRefunded: 0, amountCredited: 30_000 }),
    );
    stripeSide({ postPaymentCredit: 0 });

    await handleCreditNoteChanged(creditNoteEvent());

    expect(db.invoice.update).toHaveBeenCalledWith({
      where: { id: "inv_1" },
      data: { amountRefunded: 0, amountCredited: 0 },
    });
    expect(emitAdminEvent).not.toHaveBeenCalled();
  });

  it("accepts an expanded invoice object on the credit note", async () => {
    resolve(db.invoice.findUnique, storedInvoice());
    stripeSide({ postPaymentCredit: 1_000 });

    await handleCreditNoteChanged(creditNoteEvent({ invoice: { id: "in_1" } }));

    expect(db.invoice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeInvoiceId: "in_1" } }),
    );
  });

  it("acknowledges an invoice that is not ours", async () => {
    resolve(db.invoice.findUnique, null);

    await handleCreditNoteChanged(creditNoteEvent({ invoice: "in_other" }));

    expect(db.invoice.update).not.toHaveBeenCalled();
    expect(emitAdminEvent).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      { stripeInvoiceId: "in_other" },
      "Received refund or credit note event for unknown invoice",
    );
  });
});
