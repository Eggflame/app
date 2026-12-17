import Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeStripeClient } from "./client";
import { type FakeServices, startFakeServices } from "./fake-services";
import { STRIPE_ROUTES } from "./routes";
import { ACCOUNT_SECTIONS } from "./stripe";

let services: FakeServices;
let client: FakeStripeClient;
let stripe: Stripe;

function sdk(apiKey: string): Stripe {
  return new Stripe(apiKey, {
    host: "127.0.0.1",
    port: services.port,
    protocol: "http",
    maxNetworkRetries: 0,
  });
}

beforeAll(async () => {
  services = await startFakeServices(0);
  client = new FakeStripeClient(services.url);
  stripe = sdk("sk_test_sandbox");
});

afterAll(async () => {
  await services.stop();
});

beforeEach(() => {
  services.reset();
});

describe("authentication", () => {
  it("rejects a wrong API key with a 401", async () => {
    await expect(sdk("sk_wrong").customers.create({})).rejects.toBeInstanceOf(
      Stripe.errors.StripeAuthenticationError,
    );
  });

  it("rejects a missing bearer token", async () => {
    const response = await fetch(`${services.url}/v1/balance`);
    expect(response.status).toBe(401);
  });
});

describe("customers and tax ids", () => {
  it("replays a customer create for the same key and refuses the key with other parameters", async () => {
    const key = { idempotencyKey: "brand-acme-customer" };

    const created = await stripe.customers.create({ name: "Acme" }, key);
    const replayed = await stripe.customers.create({ name: "Acme" }, key);

    expect(replayed.id).toBe(created.id);
    expect(replayed.lastResponse.headers["idempotent-replayed"]).toBe("true");
    await expect(
      stripe.customers.create({ name: "Other" }, key),
    ).rejects.toMatchObject({ type: "StripeIdempotencyError" });
  });
  it("creates, retrieves and updates customers", async () => {
    const customer = await stripe.customers.create({
      name: "Acme GmbH",
      email: "billing@acme.test",
      address: {
        line1: "Main St 1",
        city: "Berlin",
        postal_code: "10115",
        country: "DE",
      },
      metadata: { organizationId: "org_1" },
      tax_id_data: [{ type: "eu_vat", value: "DE123456789" }],
    });
    expect(customer.id).toMatch(/^cus_/);
    expect(customer.metadata.organizationId).toBe("org_1");
    expect(customer.address?.city).toBe("Berlin");

    const updated = await stripe.customers.update(customer.id, {
      email: "new@acme.test",
    });
    expect(updated.email).toBe("new@acme.test");

    const withLine2 = await stripe.customers.update(customer.id, {
      address: { line2: "Suite 4", state: "BE" },
    });
    expect(withLine2.address).toMatchObject({
      line1: "Main St 1",
      line2: "Suite 4",
      city: "Berlin",
      state: "BE",
    });

    const cleared = await stripe.customers.update(customer.id, {
      address: { line2: "", state: "" },
    });
    expect(cleared.address).toMatchObject({
      line1: "Main St 1",
      line2: null,
      city: "Berlin",
      state: null,
    });

    const fetched = await stripe.customers.retrieve(customer.id);
    expect(fetched.id).toBe(customer.id);

    const taxIds = await stripe.customers.listTaxIds(customer.id, {
      limit: 100,
    });
    expect(taxIds.data).toHaveLength(1);
    expect(taxIds.data[0]).toMatchObject({
      type: "eu_vat",
      value: "DE123456789",
    });
  });

  it("creates tax ids via the top-level endpoint and deletes them", async () => {
    const customerId = await client.seedCustomer({ name: "Seeded" });

    const taxId = await stripe.taxIds.create({
      type: "eu_vat",
      value: "DE999999999",
      owner: { type: "customer", customer: customerId },
    });
    expect(taxId.customer).toBe(customerId);

    await stripe.customers.deleteTaxId(customerId, taxId.id);
    const taxIds = await stripe.customers.listTaxIds(customerId, { limit: 1 });
    expect(taxIds.data).toHaveLength(0);
  });

  it("answers resource_missing for unknown ids", async () => {
    await expect(
      stripe.customers.retrieve("cus_missing"),
    ).rejects.toMatchObject({ statusCode: 404, code: "resource_missing" });
  });
});

describe("brand invoices", () => {
  async function draftInvoice(amount: number) {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      due_date: Math.floor(Date.now() / 1000) + 14 * 86400,
      auto_advance: false,
      custom_fields: [{ name: "Reference Number", value: "PO-42" }],
    });
    await stripe.invoiceItems.create({
      customer: customer.id,
      invoice: invoice.id,
      amount,
      currency: "eur",
      description: "Campaign fee",
    });
    return invoice;
  }

  it("records auto_advance on create", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      collection_method: "send_invoice",
      days_until_due: 14,
      auto_advance: true,
    });
    expect(invoice.auto_advance).toBe(true);
  });

  it("turns auto_advance on at finalize when asked", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const draft = await stripe.invoices.create({
      customer: customer.id,
      collection_method: "send_invoice",
      days_until_due: 14,
      auto_advance: false,
    });
    expect(draft.auto_advance).toBe(false);

    const finalized = await stripe.invoices.finalizeInvoice(draft.id, {
      auto_advance: true,
    });
    expect(finalized.status).toBe("open");
    expect(finalized.auto_advance).toBe(true);
  });

  it("runs draft, finalize, send and void", async () => {
    const invoice = await draftInvoice(12500);
    expect(invoice.status).toBe("draft");
    expect(invoice.custom_fields?.[0]?.value).toBe("PO-42");

    const finalized = await stripe.invoices.finalizeInvoice(invoice.id);
    expect(finalized.status).toBe("open");
    expect(finalized.amount_due).toBe(12500);
    expect(finalized.number).toBeTruthy();
    expect(finalized.hosted_invoice_url).toContain(invoice.id);
    expect(finalized.invoice_pdf).toContain(invoice.id);

    const sent = await stripe.invoices.sendInvoice(invoice.id);
    expect(sent.status).toBe("open");

    const retrieved = await stripe.invoices.retrieve(invoice.id);
    expect(retrieved.lines.data[0]?.description).toBe("Campaign fee");

    const voided = await stripe.invoices.voidInvoice(invoice.id);
    expect(voided.status).toBe("void");
    expect(voided.status_transitions.voided_at).toBeTruthy();
  });

  it("updates the due date of a draft but refuses a finalized invoice", async () => {
    const draft = await draftInvoice(1000);
    const newDueDate = Math.floor(Date.now() / 1000) + 45 * 86400;

    const updated = await stripe.invoices.update(draft.id, {
      due_date: newDueDate,
    });
    expect(updated.due_date).toBe(newDueDate);

    await stripe.invoices.finalizeInvoice(draft.id);
    await expect(
      stripe.invoices.update(draft.id, { due_date: newDueDate + 86400 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("refuses an invoice update key reused with another due date, and replays it for the same one", async () => {
    const draft = await draftInvoice(1000);
    const dueDate = Math.floor(Date.now() / 1000) + 14 * 86400;
    const key = { idempotencyKey: "invoice-1-due-date" };

    await stripe.invoices.update(draft.id, { due_date: dueDate }, key);
    const replayed = await stripe.invoices.update(
      draft.id,
      { due_date: dueDate },
      key,
    );

    expect(replayed.lastResponse.headers["idempotent-replayed"]).toBe("true");
    await expect(
      stripe.invoices.update(draft.id, { due_date: dueDate + 60 }, key),
    ).rejects.toMatchObject({
      statusCode: 400,
      type: "StripeIdempotencyError",
    });
  });

  it("replays a finalize for the same key and refuses one under a new key", async () => {
    const draft = await draftInvoice(1000);
    await stripe.invoices.finalizeInvoice(
      draft.id,
      {},
      { idempotencyKey: "a" },
    );

    const replayed = await stripe.invoices.finalizeInvoice(
      draft.id,
      {},
      { idempotencyKey: "a" },
    );

    expect(replayed.status).toBe("open");
    expect(replayed.lastResponse.headers["idempotent-replayed"]).toBe("true");
    await expect(
      stripe.invoices.finalizeInvoice(draft.id, {}, { idempotencyKey: "b" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("deletes drafts and refuses finalized invoices", async () => {
    const draft = await draftInvoice(1000);
    const deleted = await stripe.invoices.del(draft.id);
    expect(deleted.deleted).toBe(true);

    const finalized = await draftInvoice(1000);
    await stripe.invoices.finalizeInvoice(finalized.id);
    await expect(stripe.invoices.del(finalized.id)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("exposes the settlement chain once paid", async () => {
    const invoice = await draftInvoice(5000);
    await stripe.invoices.finalizeInvoice(invoice.id);

    const refs = await client.payInvoice(invoice.id, {
      settledAmountCents: 5400,
      settledCurrency: "usd",
      exchangeRate: 1.08,
    });

    const paid = await stripe.invoices.retrieve(invoice.id, {
      expand: ["payments.data.payment.payment_intent"],
    });
    expect(paid.status).toBe("paid");
    expect(paid.amount_paid).toBe(5000);
    expect(paid.status_transitions.paid_at).toBeTruthy();

    const intent = paid.payments?.data[0]?.payment.payment_intent;
    expect(typeof intent).toBe("object");
    if (typeof intent === "object" && intent !== null) {
      expect(intent.latest_charge).toBe(refs.chargeId);
    }

    const charge = await stripe.charges.retrieve(refs.chargeId, {
      expand: ["balance_transaction", "payment_method_details"],
    });
    expect(charge.payment_method_details?.type).toBe("card");
    const transaction = charge.balance_transaction;
    expect(typeof transaction).toBe("object");
    if (typeof transaction === "object" && transaction !== null) {
      expect(transaction.id).toBe(refs.balanceTransactionId);
      expect(transaction.amount).toBe(5400);
      expect(transaction.currency).toBe("usd");
      expect(transaction.exchange_rate).toBe(1.08);
    }
  });

  it("lists a canceled attempt before the payment that paid", async () => {
    const invoice = await draftInvoice(5000);
    await stripe.invoices.finalizeInvoice(invoice.id);
    const refs = await client.payInvoice(invoice.id, {
      canceledAttempt: { isDefault: true },
    });

    const paid = await stripe.invoices.retrieve(invoice.id);
    expect(
      paid.payments?.data.map(({ status, is_default }) => ({
        status,
        is_default,
      })),
    ).toEqual([
      { status: "canceled", is_default: true },
      { status: "paid", is_default: false },
    ]);
    const intent = paid.payments?.data[1]?.payment.payment_intent;
    const expanded = await stripe.invoices.retrieve(invoice.id, {
      expand: ["payments.data.payment.payment_intent"],
    });
    const paidIntent = expanded.payments?.data[1]?.payment.payment_intent;
    expect(typeof intent).toBe("string");
    expect(typeof paidIntent === "object" && paidIntent?.latest_charge).toBe(
      refs.chargeId,
    );
  });

  it("settles onto the balance immediately by default", async () => {
    const invoice = await draftInvoice(5000);
    await stripe.invoices.finalizeInvoice(invoice.id);
    const refs = await client.payInvoice(invoice.id);

    const transaction = await stripe.balanceTransactions.retrieve(
      refs.balanceTransactionId,
    );
    expect(transaction.available_on).toBe(transaction.created);
    expect(transaction.status).toBe("available");
  });

  it("holds the funds pending until the requested availability date", async () => {
    const invoice = await draftInvoice(5000);
    await stripe.invoices.finalizeInvoice(invoice.id);
    const refs = await client.payInvoice(invoice.id, {
      fundsAvailableInDays: 5,
    });

    const transaction = await stripe.balanceTransactions.retrieve(
      refs.balanceTransactionId,
    );
    expect(transaction.available_on).toBe(
      transaction.created + 5 * 24 * 60 * 60,
    );
    expect(transaction.status).toBe("pending");
  });

  it("seeds an open invoice retrievable through the API", async () => {
    const customerId = await client.seedCustomer();
    const invoiceId = await client.seedInvoice({
      customer: customerId,
      amountCents: 30_000,
    });

    const invoice = await stripe.invoices.retrieve(invoiceId);
    expect(invoice.status).toBe("open");
    expect(invoice.amount_due).toBe(30_000);
    expect(invoice.currency).toBe("eur");
    expect(invoice.number).toBeTruthy();
  });

  it("seeds a paid invoice with its settlement chain", async () => {
    const customerId = await client.seedCustomer();
    const invoiceId = await client.seedInvoice({
      customer: customerId,
      amountCents: 30_000,
      status: "paid",
    });

    const invoice = await stripe.invoices.retrieve(invoiceId);
    expect(invoice.status).toBe("paid");
    expect(invoice.amount_paid).toBe(30_000);
    expect(invoice.status_transitions.paid_at).toBeTruthy();
  });

  it("seeds a voided invoice", async () => {
    const customerId = await client.seedCustomer();
    const invoiceId = await client.seedInvoice({
      customer: customerId,
      status: "void",
    });

    const invoice = await stripe.invoices.retrieve(invoiceId);
    expect(invoice.status).toBe("void");
    expect(invoice.status_transitions.voided_at).toBeTruthy();
  });

  it("refuses to seed an invoice for an unknown customer", async () => {
    await expect(
      client.seedInvoice({ customer: "cus_missing" }),
    ).rejects.toThrow(/No such customer/);
  });
});

describe("self-billed invoices", () => {
  it("pulls pending items in and pays out of band", async () => {
    const account = await client.seedConnectAccount({ verified: true });
    const buyer = await stripe.customers.create(
      { name: "Eggflame Platform" },
      { stripeAccount: account },
    );
    await stripe.invoiceItems.create(
      {
        customer: buyer.id,
        amount: 8000,
        currency: "eur",
        description: "Creator services",
      },
      { stripeAccount: account },
    );

    const invoice = await stripe.invoices.create(
      {
        customer: buyer.id,
        currency: "eur",
        collection_method: "send_invoice",
        days_until_due: 30,
        pending_invoice_items_behavior: "include",
        footer: "Self-billed invoice",
      },
      { stripeAccount: account },
    );
    expect(invoice.amount_due).toBe(8000);
    expect(invoice.due_date).toBeTruthy();

    await stripe.invoices.finalizeInvoice(
      invoice.id,
      {},
      { stripeAccount: account },
    );
    const paid = await stripe.invoices.pay(
      invoice.id,
      { paid_out_of_band: true },
      { stripeAccount: account },
    );
    expect(paid.status).toBe("paid");
    const raw: unknown = paid;
    expect(raw).toMatchObject({ paid_out_of_band: true });

    const recorded = services.lastRequest(STRIPE_ROUTES.payInvoice);
    expect(recorded?.stripeAccount).toBe(account);
    expect(recorded?.input.paid_out_of_band).toBe("true");
  });
});

describe("transfers and balance", () => {
  it("creates transfers with a destination payment", async () => {
    const account = await client.seedConnectAccount({
      verified: true,
      country: "de",
    });

    const transfer = await stripe.transfers.create({
      amount: 4000,
      currency: "eur",
      destination: account,
      metadata: { payoutId: "p1" },
      expand: ["destination_payment"],
    });
    expect(transfer.id).toMatch(/^tr_/);

    const payment = transfer.destination_payment;
    expect(typeof payment).toBe("object");
    if (typeof payment === "object" && payment !== null) {
      expect(payment.amount).toBe(4000);
      expect(payment.currency).toBe("eur");
    }

    const updated = await stripe.transfers.update(transfer.id, {
      metadata: { settled: "true" },
    });
    expect(updated.metadata).toMatchObject({ payoutId: "p1", settled: "true" });

    const fetched = await stripe.transfers.retrieve(transfer.id);
    expect(typeof fetched.destination_payment).toBe("string");
  });

  it("lists transfers by destination and creation time", async () => {
    const account = await client.seedConnectAccount({
      verified: true,
      country: "de",
    });
    const other = await client.seedConnectAccount({
      verified: true,
      country: "de",
    });
    const mine = await client.seedTransfer({
      destination: account,
      amount: 1000,
      currency: "eur",
      metadata: { payout_id: "po_1" },
    });
    await client.seedTransfer({
      destination: other,
      amount: 2000,
      currency: "eur",
    });

    const found = await stripe.transfers.list({
      destination: account,
      created: { gte: Math.floor(Date.now() / 1000) - 60 },
      limit: 100,
      expand: ["data.destination_payment"],
    });
    expect(found.data.map((transfer) => transfer.id)).toEqual([mine]);
    expect(found.data[0].metadata.payout_id).toBe("po_1");
    expect(typeof found.data[0].destination_payment).toBe("object");

    const later = await stripe.transfers.list({
      destination: account,
      created: { gte: Math.floor(Date.now() / 1000) + 3600 },
    });
    expect(later.data).toEqual([]);
  });

  it("converts cross-currency transfers with the account fx rate", async () => {
    const account = await client.seedConnectAccount({
      verified: true,
      country: "us",
      fxRate: 1.1,
    });

    const transfer = await stripe.transfers.create({
      amount: 1000,
      currency: "eur",
      destination: account,
      expand: ["destination_payment"],
    });

    const payment = transfer.destination_payment;
    expect(typeof payment).toBe("object");
    if (typeof payment === "object" && payment !== null) {
      expect(payment.amount).toBe(1100);
      expect(payment.currency).toBe("usd");

      const transaction = await stripe.balanceTransactions.retrieve(
        String(payment.balance_transaction),
        {},
        { stripeAccount: account },
      );
      expect(transaction.amount).toBe(1100);
      expect(transaction.exchange_rate).toBe(1.1);
    }
  });

  it("rejects transfers to unknown destinations", async () => {
    await expect(
      stripe.transfers.create({
        amount: 100,
        currency: "eur",
        destination: "acct_missing",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reverses a transfer in parts, up to its amount", async () => {
    const account = await client.seedConnectAccount({ verified: true });
    const id = await client.seedTransfer({
      destination: account,
      amount: 1000,
      currency: "eur",
    });

    await client.reverseTransfer(id, 400);
    expect(await stripe.transfers.retrieve(id)).toMatchObject({
      amount_reversed: 400,
      reversed: false,
    });

    await client.reverseTransfer(id, 900);
    expect(await stripe.transfers.retrieve(id)).toMatchObject({
      amount_reversed: 1000,
      reversed: true,
    });
    await expect(client.reverseTransfer("tr_missing", 1)).rejects.toThrow(
      "No such transfer",
    );
  });

  it("seeds a dashboard-style transfer the SDK reads back with its destination payment", async () => {
    const account = await client.seedConnectAccount({
      verified: true,
      country: "us",
      fxRate: 1.1,
    });
    await client.setBalance([{ amount: 0, currency: "eur" }]);

    const id = await client.seedTransfer({
      destination: account,
      amount: 1000,
      currency: "EUR",
    });

    const transfer = await stripe.transfers.retrieve(id, {
      expand: ["destination_payment"],
    });
    expect(transfer).toMatchObject({
      id,
      amount: 1000,
      currency: "eur",
      destination: account,
      metadata: {},
      reversed: false,
      amount_reversed: 0,
      source_transaction: null,
    });
    const payment = transfer.destination_payment;
    expect(typeof payment).toBe("object");
    if (typeof payment === "object" && payment !== null) {
      expect(payment.amount).toBe(1100);
      expect(payment.currency).toBe("usd");
      const transaction = await stripe.balanceTransactions.retrieve(
        String(payment.balance_transaction),
        {},
        { stripeAccount: account },
      );
      expect(transaction.exchange_rate).toBe(1.1);
    }
    expect(services.requests(STRIPE_ROUTES.createTransfer)).toHaveLength(0);
  });

  it("refuses to seed a transfer to an unknown account", async () => {
    await expect(
      client.seedTransfer({
        destination: "acct_missing",
        amount: 1000,
        currency: "eur",
      }),
    ).rejects.toThrow("No such account: acct_missing.");
  });

  it("serves the seeded balance", async () => {
    await client.setBalance([{ amount: 250000, currency: "eur" }]);
    const balance = await stripe.balance.retrieve();
    expect(balance.available).toEqual([
      expect.objectContaining({ amount: 250000, currency: "eur" }),
    ]);
  });

  it("rejects a transfer that exceeds the platform's available balance", async () => {
    const account = await client.seedConnectAccount({
      verified: true,
      country: "de",
    });
    await client.setBalance([{ amount: 1000, currency: "eur" }]);

    await expect(
      stripe.transfers.create({
        amount: 4000,
        currency: "eur",
        destination: account,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "balance_insufficient",
    });
  });

  it("allows a transfer once the balance is topped up", async () => {
    const account = await client.seedConnectAccount({
      verified: true,
      country: "de",
    });
    await client.setBalance([{ amount: 1000, currency: "eur" }]);
    await client.setBalance([{ amount: 10000, currency: "eur" }]);

    const transfer = await stripe.transfers.create({
      amount: 4000,
      currency: "eur",
      destination: account,
    });
    expect(transfer.id).toMatch(/^tr_/);
  });

  describe("with a source_transaction", () => {
    const tiedTransfer = (
      destination: string,
      sourceTransaction: string,
      amount: number,
    ) =>
      stripe.transfers.create({
        amount,
        currency: "eur",
        destination,
        source_transaction: sourceTransaction,
      });

    it("refuses transfers that together exceed the charge", async () => {
      const account = await client.seedConnectAccount({
        verified: true,
        country: "de",
      });
      await client.setBalance([{ amount: 100_000, currency: "eur" }]);
      const customer = await stripe.customers.create({ name: "Brand" });
      const invoice = await stripe.invoices.create({
        customer: customer.id,
        currency: "eur",
        auto_advance: false,
      });
      await stripe.invoiceItems.create({
        customer: customer.id,
        invoice: invoice.id,
        amount: 1000,
        currency: "eur",
        description: "Campaign fee",
      });
      await stripe.invoices.finalizeInvoice(invoice.id);
      const { chargeId } = await client.payInvoice(invoice.id);

      await expect(tiedTransfer(account, chargeId, 1500)).rejects.toMatchObject(
        {
          type: "StripeInvalidRequestError",
          statusCode: 400,
          code: undefined,
          message:
            "Transfers using this transaction as a source must not exceed the source amount of €10.00.",
        },
      );

      const first = await tiedTransfer(account, chargeId, 600);
      expect(first.source_transaction).toBe(chargeId);
      await expect(tiedTransfer(account, chargeId, 500)).rejects.toMatchObject({
        statusCode: 400,
        message:
          "Transfers using this transaction as a source must not exceed the source amount of €10.00. (There is already a transfer using this source, amounting to €6.00.)",
      });
      await expect(tiedTransfer(account, chargeId, 400)).resolves.toMatchObject(
        { amount: 400 },
      );
      expect(services.stripe.store.transfers.size).toBe(2);
    });

    it("nets reversals in the tied sum, counts the transfers, and refuses a currency other than the source's", async () => {
      const account = await client.seedConnectAccount({
        verified: true,
        country: "de",
      });
      await client.setBalance([{ amount: 100_000, currency: "eur" }]);
      const customer = await client.seedCustomer();
      const invoice = await client.seedInvoice({
        customer,
        amountCents: 1000,
        currency: "eur",
      });
      const { chargeId } = await client.payInvoice(invoice);

      const first = await tiedTransfer(account, chargeId, 600);
      await client.reverseTransfer(first.id, 300);
      await expect(tiedTransfer(account, chargeId, 500)).resolves.toMatchObject(
        { amount: 500 },
      );
      await expect(tiedTransfer(account, chargeId, 201)).rejects.toMatchObject({
        message:
          "Transfers using this transaction as a source must not exceed the source amount of €10.00. (There are already 2 transfers using this source, amounting to €8.00.)",
      });
      await expect(
        stripe.transfers.create({
          amount: 100,
          currency: "usd",
          destination: account,
          source_transaction: chargeId,
        }),
      ).rejects.toMatchObject({
        message:
          "The currency of source_transaction's balance transaction (eur) must be the same as the transfer currency (usd)",
      });
    });

    it("caps tied transfers at what a converted charge settled", async () => {
      const account = await client.seedConnectAccount({
        verified: true,
        country: "de",
      });
      await client.setBalance([{ amount: 100_000, currency: "eur" }]);
      const customer = await client.seedCustomer();
      const invoice = await client.seedInvoice({
        customer,
        amountCents: 1000,
        currency: "gbp",
      });
      const { chargeId } = await client.payInvoice(invoice, {
        settledAmountCents: 1170,
        settledCurrency: "eur",
        exchangeRate: 1.17,
      });

      await expect(tiedTransfer(account, chargeId, 1171)).rejects.toMatchObject(
        {
          message:
            "Transfers using this transaction as a source must not exceed the source amount of €11.70.",
        },
      );
      await expect(
        tiedTransfer(account, chargeId, 1170),
      ).resolves.toMatchObject({ amount: 1170 });
    });

    it("lets an untied transfer exceed the charge", async () => {
      const account = await client.seedConnectAccount({
        verified: true,
        country: "de",
      });
      await client.setBalance([{ amount: 100_000, currency: "eur" }]);
      const transfer = await stripe.transfers.create({
        amount: 1500,
        currency: "eur",
        destination: account,
      });
      expect(transfer.source_transaction).toBeNull();
    });
  });

  describe("with an idempotency key", () => {
    const params = (destination: string) => ({
      amount: 4000,
      currency: "eur",
      destination,
    });

    async function verifiedAccount() {
      return await client.seedConnectAccount({ verified: true, country: "de" });
    }

    it("replays a balance_insufficient refusal for the same key after a top-up", async () => {
      const account = await verifiedAccount();
      await client.setBalance([{ amount: 1000, currency: "eur" }]);
      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({ code: "balance_insufficient" });

      await client.setBalance([{ amount: 10000, currency: "eur" }]);

      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "balance_insufficient",
        headers: expect.objectContaining({ "idempotent-replayed": "true" }),
      });
      expect(services.stripe.store.transfers.size).toBe(0);
    });

    it("creates the transfer under a new key after a refusal", async () => {
      const account = await verifiedAccount();
      await client.setBalance([{ amount: 1000, currency: "eur" }]);
      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({ code: "balance_insufficient" });
      await client.setBalance([{ amount: 10000, currency: "eur" }]);

      const transfer = await stripe.transfers.create(params(account), {
        idempotencyKey: "key-2",
      });

      expect(transfer.id).toMatch(/^tr_/);
    });

    it("replays the created transfer for the same key and parameters", async () => {
      const account = await verifiedAccount();

      const first = await stripe.transfers.create(params(account), {
        idempotencyKey: "key-1",
      });
      const second = await stripe.transfers.create(params(account), {
        idempotencyKey: "key-1",
      });

      expect(second.id).toBe(first.id);
      expect(second.lastResponse.headers["idempotent-replayed"]).toBe("true");
      expect(first.lastResponse.headers["idempotent-replayed"]).toBeUndefined();
      expect(services.stripe.store.transfers.size).toBe(1);
    });

    it("replays a 500 stored under the key until the key expires", async () => {
      const account = await verifiedAccount();
      await client.setBalance([{ amount: 10000, currency: "eur" }]);
      await client.failNext(STRIPE_ROUTES.createTransfer, {
        status: 500,
        storedUnderKey: true,
      });
      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({ statusCode: 500 });

      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({
        statusCode: 500,
        type: "StripeAPIError",
        headers: expect.objectContaining({ "idempotent-replayed": "true" }),
      });
      expect(services.stripe.store.transfers.size).toBe(0);

      await client.expireIdempotencyKey("key-1");
      const transfer = await stripe.transfers.create(params(account), {
        idempotencyKey: "key-1",
      });
      expect(
        transfer.lastResponse.headers["idempotent-replayed"],
      ).toBeUndefined();
      expect(services.stripe.store.transfers.size).toBe(1);
    });

    it("creates the transfer and replays the 500 when the failure comes after execution", async () => {
      const account = await verifiedAccount();
      await client.setBalance([{ amount: 10000, currency: "eur" }]);
      await client.failNext(STRIPE_ROUTES.createTransfer, {
        status: 500,
        storedUnderKey: true,
        afterExecution: true,
      });
      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({ statusCode: 500 });

      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({
        statusCode: 500,
        headers: expect.objectContaining({ "idempotent-replayed": "true" }),
      });
      expect(services.stripe.store.transfers.size).toBe(1);
    });

    it("runs the request again on the same key after a 500 that was not stored", async () => {
      const account = await verifiedAccount();
      await client.setBalance([{ amount: 10000, currency: "eur" }]);
      await client.failNext(STRIPE_ROUTES.createTransfer, { status: 500 });
      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({ statusCode: 500 });

      const transfer = await stripe.transfers.create(params(account), {
        idempotencyKey: "key-1",
      });
      expect(transfer.id).toMatch(/^tr_/);
    });

    it("rejects the same key with other parameters as an idempotency_error", async () => {
      const account = await verifiedAccount();
      await client.setBalance([{ amount: 1000, currency: "eur" }]);
      await expect(
        stripe.transfers.create(params(account), { idempotencyKey: "key-1" }),
      ).rejects.toMatchObject({ code: "balance_insufficient" });
      await client.setBalance([{ amount: 10000, currency: "eur" }]);

      await expect(
        stripe.transfers.create(
          { ...params(account), source_transaction: "ch_1" },
          { idempotencyKey: "key-1" },
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        type: "StripeIdempotencyError",
        message: expect.stringContaining(
          "Keys for idempotent requests can only be used with the same parameters",
        ),
      });
      expect(services.stripe.store.transfers.size).toBe(0);
    });

    it("keeps nothing for a request that fails parameter validation", async () => {
      const account = await verifiedAccount();
      await expect(
        stripe.transfers.create(params("acct_missing"), {
          idempotencyKey: "key-1",
        }),
      ).rejects.toMatchObject({ statusCode: 400 });

      const transfer = await stripe.transfers.create(params(account), {
        idempotencyKey: "key-1",
      });

      expect(transfer.id).toMatch(/^tr_/);
    });

    it("records the key on the request", async () => {
      const account = await verifiedAccount();
      await stripe.transfers.create(params(account), {
        idempotencyKey: "key-1",
      });

      expect(services.lastRequest(STRIPE_ROUTES.createTransfer)).toMatchObject({
        idempotencyKey: "key-1",
      });
    });
  });
});

describe("refunds and credit notes", () => {
  async function paidInvoice() {
    const customer = await client.seedCustomer();
    const invoice = await client.seedInvoice({ customer, amountCents: 1000 });
    const refs = await client.payInvoice(invoice);
    return { invoice, ...refs };
  }

  it("reports a partial refund through charge.amount_refunded, refuses more than is left and keeps the invoice paid", async () => {
    const { invoice, chargeId } = await paidInvoice();
    expect(await stripe.charges.retrieve(chargeId)).toMatchObject({
      amount_refunded: 0,
      refunded: false,
    });

    await client.refundCharge(chargeId, 300);
    expect(await stripe.charges.retrieve(chargeId)).toMatchObject({
      amount_refunded: 300,
      refunded: false,
    });
    await expect(client.refundCharge(chargeId, 701)).rejects.toThrow(
      "exceeds the unrefunded amount",
    );
    await client.refundCharge(chargeId, 700);
    expect(await stripe.charges.retrieve(chargeId)).toMatchObject({
      amount_refunded: 1000,
      refunded: true,
    });
    expect((await stripe.invoices.retrieve(invoice)).status).toBe("paid");
  });

  it("finds the invoice of a charge through its payment intent", async () => {
    const { invoice, chargeId, paymentIntentId } = await paidInvoice();
    expect((await stripe.charges.retrieve(chargeId)).payment_intent).toBe(
      paymentIntentId,
    );

    const payments = await stripe.invoicePayments.list({
      payment: { type: "payment_intent", payment_intent: paymentIntentId },
      limit: 1,
    });
    expect(payments.data.map((payment) => payment.invoice)).toEqual([invoice]);
    const none = await stripe.invoicePayments.list({
      payment: { type: "payment_intent", payment_intent: "pi_missing" },
    });
    expect(none.data).toEqual([]);
  });

  it("reports credit notes on a paid invoice through post_payment_credit_notes_amount, up to its total", async () => {
    const { invoice } = await paidInvoice();
    await client.createCreditNote(invoice, 200);
    await client.createCreditNote(invoice, 100);
    expect(await stripe.invoices.retrieve(invoice)).toMatchObject({
      status: "paid",
      post_payment_credit_notes_amount: 300,
      pre_payment_credit_notes_amount: 0,
    });

    await expect(client.createCreditNote(invoice, 701)).rejects.toThrow(
      "cannot exceed the invoice total",
    );
  });

  it("refuses a credit note on an invoice that is not paid", async () => {
    const customer = await client.seedCustomer();
    const invoice = await client.seedInvoice({ customer, amountCents: 1000 });
    await expect(client.createCreditNote(invoice, 100)).rejects.toThrow(
      "is not paid",
    );
  });
});

describe("v2 core accounts", () => {
  const include = ACCOUNT_SECTIONS;

  it("replays an account create for the same key and refuses the key with other parameters", async () => {
    const params = (email: string) => ({
      contact_email: email,
      identity: { country: "nl" },
    });
    const key = { idempotencyKey: "creator-1-account" };

    const created = await stripe.v2.core.accounts.create(
      params("a@test.dev"),
      key,
    );
    const replayed = await stripe.v2.core.accounts.create(
      params("a@test.dev"),
      key,
    );

    expect(replayed.id).toBe(created.id);
    expect(services.stripe.store.accounts.size).toBe(1);
    await expect(
      stripe.v2.core.accounts.create(params("b@test.dev"), key),
    ).rejects.toBeDefined();
    expect(services.stripe.store.accounts.size).toBe(1);
  });

  it("runs a v2 account create again after Stripe refused it", async () => {
    const key = { idempotencyKey: "creator-2-account" };

    await expect(
      stripe.v2.core.accounts.create({ contact_email: "c@test.dev" }, key),
    ).rejects.toBeDefined();
    expect(services.stripe.store.idempotency.has("creator-2-account")).toBe(
      false,
    );
  });

  it("creates pending accounts and verifies them via the control plane", async () => {
    const created = await stripe.v2.core.accounts.create({
      contact_email: "creator@test.dev",
      display_name: "Creator Studio",
      dashboard: "express",
      identity: { country: "de" },
      defaults: {
        responsibilities: {
          fees_collector: "application",
          losses_collector: "application",
        },
      },
      configuration: {
        merchant: { capabilities: { card_payments: { requested: true } } },
        recipient: {
          capabilities: {
            stripe_balance: { stripe_transfers: { requested: true } },
          },
        },
      },
      metadata: { organizationId: "org_9" },
    });
    expect(created.id).toMatch(/^acct_/);
    expect(created.metadata?.organizationId).toBe("org_9");

    const pending = await stripe.v2.core.accounts.retrieve(created.id, {
      include: [...include],
    });
    expect(
      pending.configuration?.merchant?.capabilities?.card_payments?.status,
    ).toBe("pending");
    expect(
      pending.configuration?.recipient?.capabilities?.stripe_balance
        ?.stripe_transfers?.status,
    ).toBe("pending");
    expect(pending.requirements?.summary?.minimum_deadline?.status).toBe(
      "currently_due",
    );
    expect(pending.requirements?.entries?.[0]?.awaiting_action_from).toBe(
      "user",
    );
    expect(pending.identity?.country).toBe("de");
    expect(pending.defaults?.currency).toBe("eur");

    await client.setAccountVerified(created.id, true);
    const verified = await stripe.v2.core.accounts.retrieve(created.id, {
      include: [...include],
    });
    expect(
      verified.configuration?.merchant?.capabilities?.card_payments?.status,
    ).toBe("active");
    expect(
      verified.configuration?.recipient?.capabilities?.stripe_balance
        ?.stripe_transfers?.status,
    ).toBe("active");
    expect(verified.requirements?.entries).toEqual([]);
    expect(verified.requirements?.summary?.minimum_deadline).toBeNull();
  });

  it("creates onboarding account links", async () => {
    const account = await client.seedConnectAccount({});
    const link = await stripe.v2.core.accountLinks.create({
      account,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          return_url: "http://127.0.0.1:3110/return",
          refresh_url: "http://127.0.0.1:3110/refresh",
        },
      },
    });
    expect(link.url).toContain(account);
  });
});

describe("tax rates", () => {
  it("creates and lists tax rates on the platform account", async () => {
    const created = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: true,
      country: "NL",
      tax_type: "vat",
      metadata: { role: "nl_vat" },
    });
    expect(created.id).toMatch(/^txr_/);
    expect(created.inclusive).toBe(true);
    expect(created.percentage).toBe(21);
    expect(created.metadata).toEqual({ role: "nl_vat" });

    const rates = await stripe.taxRates.list({ active: true, inclusive: true });
    expect(rates.data.map((rate) => rate.id)).toEqual([created.id]);
  });

  it("scopes tax rates to the connected account that created them", async () => {
    const account = await client.seedConnectAccount({ verified: true });

    const platformRate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: true,
      country: "NL",
      tax_type: "vat",
    });
    const connectedRate = await stripe.taxRates.create(
      {
        display_name: "BTW",
        percentage: 21,
        inclusive: true,
        country: "NL",
        tax_type: "vat",
      },
      { stripeAccount: account },
    );

    const platformRates = await stripe.taxRates.list({});
    expect(platformRates.data.map((rate) => rate.id)).toEqual([
      platformRate.id,
    ]);

    const connectedRates = await stripe.taxRates.list(
      {},
      { stripeAccount: account },
    );
    expect(connectedRates.data.map((rate) => rate.id)).toEqual([
      connectedRate.id,
    ]);
  });

  it("filters listed tax rates by active and inclusive", async () => {
    const inclusiveRate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: true,
      country: "NL",
      tax_type: "vat",
    });
    const exclusiveRate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: false,
      country: "NL",
      tax_type: "vat",
      active: false,
    });

    const activeOnly = await stripe.taxRates.list({ active: true });
    expect(activeOnly.data.map((rate) => rate.id)).toEqual([inclusiveRate.id]);

    const exclusiveOnly = await stripe.taxRates.list({ inclusive: false });
    expect(exclusiveOnly.data.map((rate) => rate.id)).toEqual([
      exclusiveRate.id,
    ]);
  });
});

describe("invoice tax computation", () => {
  async function draftInvoiceWithRate(
    amount: number,
    rate: { id: string },
    options: { onItem: boolean },
  ) {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
      auto_advance: false,
      default_tax_rates: options.onItem ? undefined : [rate.id],
    });
    await stripe.invoiceItems.create({
      customer: customer.id,
      invoice: invoice.id,
      amount,
      currency: "eur",
      description: "Campaign fee",
      tax_rates: options.onItem ? [rate.id] : undefined,
    });
    return stripe.invoices.retrieve(invoice.id);
  }

  it("adds exclusive tax on top of the line and invoice totals", async () => {
    const rate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: false,
      country: "NL",
      tax_type: "vat",
    });

    const invoice = await draftInvoiceWithRate(10_000, rate, {
      onItem: true,
    });

    const line = invoice.lines.data[0];
    expect(line?.amount).toBe(10_000);
    expect(line?.taxes).toEqual([
      expect.objectContaining({
        amount: 2100,
        taxable_amount: 10_000,
        tax_behavior: "exclusive",
        taxability_reason: "standard_rated",
        type: "tax_rate_details",
        tax_rate_details: { tax_rate: rate.id },
      }),
    ]);

    expect(invoice.subtotal).toBe(10_000);
    expect(invoice.subtotal_excluding_tax).toBe(10_000);
    expect(invoice.total).toBe(12_100);
    expect(invoice.total_excluding_tax).toBe(10_000);
    expect(invoice.amount_due).toBe(12_100);
    expect(invoice.total_taxes).toEqual([
      expect.objectContaining({ amount: 2100, taxable_amount: 10_000 }),
    ]);
  });

  it("extracts inclusive tax from the line and invoice totals", async () => {
    const rate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: true,
      country: "NL",
      tax_type: "vat",
    });

    const invoice = await draftInvoiceWithRate(12_100, rate, {
      onItem: true,
    });

    const line = invoice.lines.data[0];
    expect(line?.amount).toBe(12_100);
    expect(line?.taxes).toEqual([
      expect.objectContaining({
        amount: 2100,
        taxable_amount: 10_000,
        tax_behavior: "inclusive",
      }),
    ]);

    expect(invoice.subtotal).toBe(12_100);
    expect(invoice.subtotal_excluding_tax).toBe(10_000);
    expect(invoice.total).toBe(12_100);
    expect(invoice.total_excluding_tax).toBe(10_000);
    expect(invoice.amount_due).toBe(12_100);
  });

  it("lands an inclusive line on a gross that no exclusive net reaches", async () => {
    const rate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: true,
      country: "NL",
      tax_type: "vat",
    });

    const invoice = await draftInvoiceWithRate(10_000, rate, {
      onItem: true,
    });

    expect(invoice.lines.data[0]?.taxes).toEqual([
      expect.objectContaining({ amount: 1_736, taxable_amount: 8_264 }),
    ]);
    expect(invoice.total_excluding_tax).toBe(8_264);
    expect(invoice.total).toBe(10_000);
    expect(invoice.amount_due).toBe(10_000);
  });

  it("falls back to the invoice's default_tax_rates when the item has none", async () => {
    const rate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: false,
      country: "NL",
      tax_type: "vat",
    });

    const invoice = await draftInvoiceWithRate(10_000, rate, {
      onItem: false,
    });

    expect(invoice.lines.data[0]?.taxes).toEqual([
      expect.objectContaining({ amount: 2100 }),
    ]);
    expect(invoice.total).toBe(12_100);
    expect(invoice.default_tax_rates.map((rate) => rate.id)).toEqual([rate.id]);
  });

  it("stores and returns rendering.amount_tax_display", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      collection_method: "send_invoice",
      days_until_due: 30,
      rendering: { amount_tax_display: "exclude_tax" },
    });

    expect(invoice.rendering).toEqual({
      amount_tax_display: "exclude_tax",
      pdf: null,
      template: null,
      template_version: null,
    });
    expect(
      (await stripe.invoices.retrieve(invoice.id)).rendering
        ?.amount_tax_display,
    ).toBe("exclude_tax");
  });

  it("leaves rendering null when it is not set", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      collection_method: "send_invoice",
      days_until_due: 30,
    });

    expect(invoice.rendering).toBeNull();
  });

  it("rejects an invalid rendering.amount_tax_display", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });

    await expect(
      stripe.invoices.create({
        customer: customer.id,
        collection_method: "send_invoice",
        days_until_due: 30,
        rendering: {
          amount_tax_display:
            "net" as Stripe.InvoiceCreateParams.Rendering.AmountTaxDisplay,
        },
      }),
    ).rejects.toThrow(/amount_tax_display/);
  });

  it("leaves invoices without tax rates unchanged", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
      auto_advance: false,
    });
    await stripe.invoiceItems.create({
      customer: customer.id,
      invoice: invoice.id,
      amount: 5000,
      currency: "eur",
    });

    const retrieved = await stripe.invoices.retrieve(invoice.id);
    expect(retrieved.lines.data[0]?.taxes).toEqual([]);
    expect(retrieved.subtotal).toBe(5000);
    expect(retrieved.total).toBe(5000);
    expect(retrieved.total_excluding_tax).toBe(5000);
    expect(retrieved.total_taxes).toEqual([]);
    expect(retrieved.default_tax_rates).toEqual([]);
  });

  it("uses the tax-inclusive total once an invoice with exclusive tax is paid", async () => {
    const rate = await stripe.taxRates.create({
      display_name: "BTW",
      percentage: 21,
      inclusive: false,
      country: "NL",
      tax_type: "vat",
    });
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
      auto_advance: false,
      default_tax_rates: [rate.id],
    });
    await stripe.invoiceItems.create({
      customer: customer.id,
      invoice: invoice.id,
      amount: 10_000,
      currency: "eur",
    });
    await stripe.invoices.finalizeInvoice(invoice.id);

    const refs = await client.payInvoice(invoice.id);
    const paid = await stripe.invoices.retrieve(invoice.id);
    expect(paid.status).toBe("paid");
    expect(paid.amount_paid).toBe(12_100);

    const charge = await stripe.charges.retrieve(refs.chargeId);
    expect(charge.amount).toBe(12_100);
  });

  it("rejects an unknown tax rate on an invoice's default_tax_rates", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    await expect(
      stripe.invoices.create({
        customer: customer.id,
        currency: "eur",
        collection_method: "send_invoice",
        days_until_due: 30,
        default_tax_rates: ["txr_missing"],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an unknown tax rate on an invoice item", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    await expect(
      stripe.invoiceItems.create({
        customer: customer.id,
        amount: 1000,
        currency: "eur",
        tax_rates: ["txr_missing"],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("invoice item updates and deletes", () => {
  async function draftWithItem(amount: number) {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
    });
    const item = await stripe.invoiceItems.create({
      customer: customer.id,
      invoice: invoice.id,
      amount,
      currency: "eur",
      description: "Campaign fee",
    });
    return { customer, invoice, item };
  }

  it("updates an item's amount and description, reflected in the invoice", async () => {
    const { invoice, item } = await draftWithItem(10_000);

    const updated = await stripe.invoiceItems.update(item.id, {
      amount: 15_000,
      description: "Updated fee",
    });
    expect(updated.amount).toBe(15_000);
    expect(updated.description).toBe("Updated fee");

    const retrieved = await stripe.invoices.retrieve(invoice.id);
    expect(retrieved.total).toBe(15_000);
    expect(retrieved.lines.data[0]?.description).toBe("Updated fee");
  });

  it("accepts a zero amount on both create and update", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const zero = await stripe.invoiceItems.create({
      customer: customer.id,
      amount: 0,
      currency: "eur",
    });
    expect(zero.amount).toBe(0);

    const { item } = await draftWithItem(10_000);
    const updated = await stripe.invoiceItems.update(item.id, { amount: 0 });
    expect(updated.amount).toBe(0);
  });

  it("deletes an item, removing it from the invoice's totals", async () => {
    const { customer, invoice, item } = await draftWithItem(10_000);
    const second = await stripe.invoiceItems.create({
      customer: customer.id,
      invoice: invoice.id,
      amount: 5_000,
      currency: "eur",
    });

    const deleted = await stripe.invoiceItems.del(item.id);
    expect(deleted.deleted).toBe(true);

    const retrieved = await stripe.invoices.retrieve(invoice.id);
    expect(retrieved.total).toBe(5_000);
    expect(retrieved.lines.data).toHaveLength(1);
    expect(retrieved.lines.data[0]?.id).toBe(second.id);
  });

  it("rejects updating or deleting an item once its invoice is finalized", async () => {
    const { invoice, item } = await draftWithItem(10_000);
    await stripe.invoices.finalizeInvoice(invoice.id);

    await expect(
      stripe.invoiceItems.update(item.id, { amount: 1 }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(stripe.invoiceItems.del(item.id)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("carries the real parent shape on a line item", async () => {
    const { invoice, item } = await draftWithItem(10_000);
    const retrieved = await stripe.invoices.retrieve(invoice.id);
    const line = retrieved.lines.data[0];

    expect(line?.parent).toEqual({
      type: "invoice_item_details",
      invoice_item_details: {
        invoice_item: item.id,
        proration: false,
        proration_details: null,
        subscription: null,
      },
      subscription_item_details: null,
    });
  });
});

describe("draft invoice updates", () => {
  it("sets and clears custom_fields and default_tax_rates", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const rate = await stripe.taxRates.create({
      display_name: "VAT",
      percentage: 21,
      inclusive: false,
    });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
    });

    const updated = await stripe.invoices.update(invoice.id, {
      custom_fields: [{ name: "Reference Number", value: "PO-1" }],
      default_tax_rates: [rate.id],
      description: "Campaign invoice",
    });
    expect(updated.custom_fields).toEqual([
      { name: "Reference Number", value: "PO-1" },
    ]);
    expect(updated.default_tax_rates.map((entry) => entry.id)).toEqual([
      rate.id,
    ]);
    expect(updated.description).toBe("Campaign invoice");

    const cleared = await stripe.invoices.update(invoice.id, {
      custom_fields: "",
      default_tax_rates: "",
    });
    expect(cleared.custom_fields).toBeNull();
    expect(cleared.default_tax_rates).toEqual([]);
  });

  it("sets and clears the footer on a draft", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
    });

    const updated = await stripe.invoices.update(invoice.id, {
      footer: "Reverse charge / BTW verlegd",
    });
    expect(updated.footer).toBe("Reverse charge / BTW verlegd");

    const cleared = await stripe.invoices.update(invoice.id, { footer: "" });
    expect(cleared.footer).toBeNull();
  });

  it("rejects an unknown tax rate on a default_tax_rates update", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
    });

    await expect(
      stripe.invoices.update(invoice.id, {
        default_tax_rates: ["txr_missing"],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("pending_invoice_items_behavior", () => {
  it("exclude leaves a pending item unattached", async () => {
    const account = await client.seedConnectAccount({ verified: true });
    const buyer = await stripe.customers.create(
      { name: "Eggflame Platform" },
      { stripeAccount: account },
    );
    await stripe.invoiceItems.create(
      {
        customer: buyer.id,
        amount: 8000,
        currency: "eur",
        description: "Creator services",
      },
      { stripeAccount: account },
    );

    const invoice = await stripe.invoices.create(
      {
        customer: buyer.id,
        currency: "eur",
        collection_method: "send_invoice",
        days_until_due: 30,
        pending_invoice_items_behavior: "exclude",
      },
      { stripeAccount: account },
    );

    expect(invoice.lines.data).toHaveLength(0);
    expect(invoice.amount_due).toBe(0);
  });

  it("keeps interleaved drafts isolated when each item names its invoice", async () => {
    const account = await client.seedConnectAccount({ verified: true });
    const buyer = await stripe.customers.create(
      { name: "Eggflame Platform" },
      { stripeAccount: account },
    );
    const options = { stripeAccount: account };
    const draft = () =>
      stripe.invoices.create(
        {
          customer: buyer.id,
          currency: "eur",
          collection_method: "send_invoice",
          days_until_due: 30,
          pending_invoice_items_behavior: "exclude",
        },
        options,
      );
    const item = (invoice: string, amount: number) =>
      stripe.invoiceItems.create(
        { customer: buyer.id, invoice, amount, currency: "eur" },
        options,
      );

    const draftA = await draft();
    const draftB = await draft();
    await item(draftA.id, 1000);
    await item(draftB.id, 2500);

    const a = await stripe.invoices.retrieve(draftA.id, {}, options);
    const b = await stripe.invoices.retrieve(draftB.id, {}, options);
    expect(a.amount_due).toBe(1000);
    expect(b.amount_due).toBe(2500);
    expect(a.lines.data).toHaveLength(1);
    expect(b.lines.data).toHaveLength(1);
  });

  it("rejects an item that names an unknown invoice", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });

    await expect(
      stripe.invoiceItems.create({
        customer: customer.id,
        invoice: "in_missing",
        amount: 100,
        currency: "eur",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an unknown behaviour value", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });

    await expect(
      stripe.invoices.create({
        customer: customer.id,
        currency: "eur",
        collection_method: "send_invoice",
        days_until_due: 30,
        pending_invoice_items_behavior:
          "bogus" as Stripe.InvoiceCreateParams.PendingInvoiceItemsBehavior,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("send_invoice due date", () => {
  it("rejects a send_invoice create without due_date or days_until_due", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });

    await expect(
      stripe.invoices.create({
        customer: customer.id,
        currency: "eur",
        collection_method: "send_invoice",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message:
        "If invoice collection method is 'send_invoice', you must specify 'due_date' or 'days_until_due'.",
    });
  });
});

describe("getInvoice control op", () => {
  it("returns the invoice, then null once it's deleted", async () => {
    const customer = await stripe.customers.create({ name: "Brand" });
    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: "eur",
      collection_method: "send_invoice",
      days_until_due: 30,
    });

    const fetched = await client.getInvoice(invoice.id);
    expect(fetched?.id).toBe(invoice.id);
    expect(fetched?.status).toBe("draft");

    await stripe.invoices.del(invoice.id);
    expect(await client.getInvoice(invoice.id)).toBeNull();
  });

  it("returns null for an unknown id", async () => {
    expect(await client.getInvoice("in_missing")).toBeNull();
  });
});

describe("fault injection and recorded traffic", () => {
  it("fails the next request then recovers", async () => {
    services.failNext(STRIPE_ROUTES.getBalance);

    await expect(stripe.balance.retrieve()).rejects.toBeInstanceOf(
      Stripe.errors.StripeAPIError,
    );
    const balance = await stripe.balance.retrieve();
    expect(balance.object).toBe("balance");

    const requests = services.requests(STRIPE_ROUTES.getBalance);
    expect(requests.map((request) => request.injectedFailure)).toEqual([
      true,
      false,
    ]);
    expect(requests[0]?.status).toBe(500);
  });

  it("skips ahead to a later request via the control plane", async () => {
    await client.failNext(STRIPE_ROUTES.createCustomer, {
      skip: 1,
      status: 500,
    });

    const first = await stripe.customers.create({ name: "A" });
    expect(first.id).toMatch(/^cus_/);
    await expect(stripe.customers.create({ name: "B" })).rejects.toBeInstanceOf(
      Stripe.errors.StripeAPIError,
    );

    expect(await client.requestCount(STRIPE_ROUTES.createCustomer)).toBe(2);
    const last = await client.lastRequest(STRIPE_ROUTES.createCustomer);
    expect(last?.injectedFailure).toBe(true);
  });

  it("injects Stripe-shaped 4xx errors", async () => {
    services.failNext(STRIPE_ROUTES.createTransfer, { status: 400 });
    await expect(
      stripe.transfers.create({
        amount: 1,
        currency: "eur",
        destination: "acct_any",
      }),
    ).rejects.toBeInstanceOf(Stripe.errors.StripeInvalidRequestError);
  });

  it("records decoded request inputs", async () => {
    await stripe.customers.create({
      name: "Recorded",
      metadata: { key: "value" },
    });

    const last = services.lastRequest(STRIPE_ROUTES.createCustomer);
    expect(last?.method).toBe("POST");
    expect(last?.status).toBe(200);
    expect(last?.stripeAccount).toBeNull();
    expect(last?.input).toMatchObject({
      name: "Recorded",
      metadata: { key: "value" },
    });
  });

  it("clears traffic and faults but keeps the records reset drops", async () => {
    const customerId = await client.seedCustomer({ name: "Kept" });
    await stripe.customers.retrieve(customerId);
    services.failNext(STRIPE_ROUTES.getBalance);

    await client.clearTraffic();
    expect(await client.requests()).toEqual([]);

    const balance = await stripe.balance.retrieve();
    expect(balance.object).toBe("balance");
    const kept = await stripe.customers.retrieve(customerId);
    expect(kept.id).toBe(customerId);

    await client.reset();
    await expect(stripe.customers.retrieve(customerId)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("holds a request for a test in another process until it releases it", async () => {
    await client.holdNext(STRIPE_ROUTES.getBalance);
    expect(await client.isHeld(STRIPE_ROUTES.getBalance)).toBe(false);

    const answered = stripe.balance.retrieve();
    await expect.poll(() => client.isHeld(STRIPE_ROUTES.getBalance)).toBe(true);
    expect(await client.requestCount(STRIPE_ROUTES.getBalance)).toBe(0);

    await client.release(STRIPE_ROUTES.getBalance);
    expect((await answered).object).toBe("balance");
    expect(await client.isHeld(STRIPE_ROUTES.getBalance)).toBe(false);
  });

  it("lets a held request through when the next test clears the traffic", async () => {
    await client.holdNext(STRIPE_ROUTES.getBalance);
    const answered = stripe.balance.retrieve();
    await expect.poll(() => client.isHeld(STRIPE_ROUTES.getBalance)).toBe(true);

    await client.clearTraffic();
    expect((await answered).object).toBe("balance");
  });
});
