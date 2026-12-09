import Stripe from "stripe";
import { isDeterministicRefusal } from "@/features/payouts/transfer-refusal";
import type { Observation, ScenarioResult } from "./compare";

/**
 * One Stripe to run the scenarios against. Fixtures that only the real Stripe
 * or only the fake can build (a connected account, a card charge, balance) go
 * through these methods; every step a scenario compares goes through `stripe`,
 * the same SDK calls on both backends.
 */
export interface StripeBackend {
  readonly stripe: Stripe;
  readonly metadata: Record<string, string>;
  customer(): Promise<string>;
  transferableAccount(): Promise<string>;
  /** A card charge on a paid invoice, for `amount` cents in `CURRENCY`. */
  paidCharge(amount: number): Promise<string>;
  /**
   * A card charge for `amount` cents in GBP on a paid invoice. Stripe converts
   * it into the platform's EUR balance (the platform holds EUR and USD), so the charge and its balance
   * transaction hold different currencies.
   */
  convertedCharge(amount: number): Promise<string>;
  /** Reverses `amount` cents of a transfer, as a dashboard reversal would. */
  reverseTransfer(transfer: string, amount: number): Promise<void>;
  topUp(amount: number): Promise<void>;
  /** Registers an invoice for cleanup. */
  trackInvoice(id: string): void;
  key(label: string): string;
}

export const CURRENCY = "eur";
const CHARGE = 1000;

type Scenario = {
  name: string;
  /** Where the expected values come from, until a recorded run replaces them. */
  source: string;
  /** True until a recorded sandbox run holds this scenario's results. */
  awaitingRecording?: true;
  run(backend: StripeBackend): Promise<ScenarioResult>;
};

async function attempt<T>(
  call: () => Promise<T>,
  view: (value: T) => Observation,
): Promise<Observation> {
  try {
    return { ok: true, ...view(await call()) };
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      return { ok: false, error: errorView(error) };
    }
    throw error;
  }
}

type ErrorField = keyof ReturnType<typeof errorView>;

/** Keeps only the error fields that a verified Stripe answer pins. */
function refusal(
  outcome: Observation,
  fields: readonly ErrorField[],
): Observation {
  if (outcome.ok) return outcome;
  const error = outcome.error as Record<ErrorField, unknown>;
  return {
    ok: false,
    error: Object.fromEntries(fields.map((field) => [field, error[field]])),
  };
}

function errorView(error: Stripe.errors.StripeError) {
  return {
    type: error.type,
    rawType: error.rawType ?? null,
    statusCode: error.statusCode ?? null,
    code: error.code ?? null,
    message: error.message,
    replayed: error.headers?.["idempotent-replayed"] === "true",
    deterministic: isDeterministicRefusal(error),
  };
}

function replayed(response: {
  lastResponse?: Stripe.Response<unknown>["lastResponse"];
}) {
  return response.lastResponse?.headers?.["idempotent-replayed"] === "true";
}

const transferView = (transfer: Stripe.Response<Stripe.Transfer>) => ({
  id: transfer.id,
  amount: transfer.amount,
  currency: transfer.currency,
  destination: transfer.destination,
  source_transaction: transfer.source_transaction,
  reversed: transfer.reversed,
  amount_reversed: transfer.amount_reversed,
  payout_id: transfer.metadata.payout_id ?? null,
  replayed: replayed(transfer),
});

const invoiceView = (invoice: Stripe.Invoice) => ({
  id: invoice.id,
  status: invoice.status,
  auto_advance: invoice.auto_advance,
  total: invoice.total,
  amount_due: invoice.amount_due,
  amount_paid: invoice.amount_paid,
});

function transfer(
  backend: StripeBackend,
  params: {
    amount: number;
    destination: string;
    source_transaction?: string;
    payout_id?: string;
  },
  idempotencyKey: string,
) {
  const { payout_id, ...rest } = params;
  return backend.stripe.transfers.create(
    {
      ...rest,
      currency: CURRENCY,
      metadata: {
        ...backend.metadata,
        ...(payout_id ? { payout_id } : {}),
      },
    },
    { idempotencyKey },
  );
}

async function draftInvoice(
  backend: StripeBackend,
  customer: string,
  options: {
    autoAdvance: boolean;
    items: { amount: number; description: string }[];
  },
) {
  const invoice = await backend.stripe.invoices.create(
    {
      customer,
      currency: CURRENCY,
      collection_method: "charge_automatically",
      auto_advance: options.autoAdvance,
      pending_invoice_items_behavior: "exclude",
      metadata: backend.metadata,
    },
    { idempotencyKey: backend.key("invoice") },
  );
  backend.trackInvoice(invoice.id);
  for (const item of options.items) {
    await backend.stripe.invoiceItems.create(
      {
        customer,
        invoice: invoice.id,
        currency: CURRENCY,
        amount: item.amount,
        description: item.description,
        metadata: backend.metadata,
      },
      { idempotencyKey: backend.key("item") },
    );
  }
  return backend.stripe.invoices.retrieve(invoice.id);
}

function pendingItem(
  backend: StripeBackend,
  customer: string,
  description: string,
) {
  return backend.stripe.invoiceItems.create(
    {
      customer,
      currency: CURRENCY,
      amount: 500,
      description,
      metadata: backend.metadata,
    },
    { idempotencyKey: backend.key("pending-item") },
  );
}

async function includingInvoice(backend: StripeBackend, customer: string) {
  const invoice = await backend.stripe.invoices.create(
    {
      customer,
      currency: CURRENCY,
      pending_invoice_items_behavior: "include",
      metadata: backend.metadata,
    },
    { idempotencyKey: backend.key("invoice") },
  );
  backend.trackInvoice(invoice.id);
  return invoice.id;
}

async function lineDescriptions(backend: StripeBackend, invoiceId: string) {
  const invoice = await backend.stripe.invoices.retrieve(invoiceId, {
    expand: ["lines"],
  });
  return invoice.lines.data.map((line) => line.description).sort();
}

const OVER_CHARGE = 1500;

export const SCENARIOS: Scenario[] = [
  {
    name: "transfers tied to a card charge",
    source:
      "billing.md, Release flow: tied Transfers of a charge add up to at most its amount; Stripe replays a key",
    async run(backend) {
      const charge = await backend.paidCharge(CHARGE);
      const account = await backend.transferableAccount();
      const first = backend.key("transfer");
      const within = () =>
        transfer(
          backend,
          { amount: 600, destination: account, source_transaction: charge },
          first,
        );
      return {
        "600 of the 1000 charge": await attempt(within, transferView),
        "the same key again": await attempt(within, transferView),
        "401 more on a new key": refusal(
          await attempt(
            () =>
              transfer(
                backend,
                {
                  amount: 401,
                  destination: account,
                  source_transaction: charge,
                },
                backend.key("transfer"),
              ),
            transferView,
          ),
          ["type", "statusCode", "code", "message"],
        ),
        "the last 400 on a new key": await attempt(
          () =>
            transfer(
              backend,
              { amount: 400, destination: account, source_transaction: charge },
              backend.key("transfer"),
            ),
          transferView,
        ),
      };
    },
  },
  {
    name: "a refused transfer and its key",
    source:
      "transfer-idempotency and transfer-source-transaction contract tests; testing.md, Verified Stripe behavior (2026-12-03)",
    async run(backend) {
      const charge = await backend.paidCharge(CHARGE);
      const account = await backend.transferableAccount();
      await backend.topUp(OVER_CHARGE * 2);
      const key = backend.key("transfer");
      const over = (amount: number) => () =>
        transfer(
          backend,
          { amount, destination: account, source_transaction: charge },
          key,
        );
      const fields = [
        "type",
        "rawType",
        "statusCode",
        "code",
        "message",
        "replayed",
      ] as const;
      return {
        "1500 tied to the 1000 charge": refusal(
          await attempt(over(OVER_CHARGE), transferView),
          fields,
        ),
        "the same key again": refusal(
          await attempt(over(OVER_CHARGE), transferView),
          fields,
        ),
        "the same key with another amount": refusal(
          await attempt(over(OVER_CHARGE + 1), transferView),
          ["type", "rawType"],
        ),
        "1500 from the balance on a new key": await attempt(
          () =>
            transfer(
              backend,
              { amount: OVER_CHARGE, destination: account },
              backend.key("transfer"),
            ),
          transferView,
        ),
      };
    },
  },
  {
    name: "a transfer to a missing destination",
    source: "transfer-retry contract test (#568)",
    async run(backend) {
      const account = await backend.transferableAccount();
      await backend.topUp(CHARGE * 2);
      const key = backend.key("transfer");
      return {
        "to an account that does not exist": refusal(
          await attempt(
            () =>
              transfer(
                backend,
                {
                  amount: CHARGE,
                  destination: "acct_doesnotexist",
                  payout_id: "payout-differential",
                },
                key,
              ),
            transferView,
          ),
          ["deterministic"],
        ),
        "a retry on the next key to the right account": await attempt(
          () =>
            transfer(
              backend,
              {
                amount: CHARGE,
                destination: account,
                payout_id: "payout-differential",
              },
              `${key}-retry-1`,
            ),
          transferView,
        ),
      };
    },
  },
  {
    name: "an invoice from draft to void",
    source:
      "auto-advance and activation contract tests; billing.md: Stripe fills amount_due on a draft once an item is added",
    async run(backend) {
      const customer = await backend.customer();
      const draft = await draftInvoice(backend, customer, {
        autoAdvance: false,
        items: [{ amount: CHARGE, description: "Differential item" }],
      });
      const finalized = await attempt(
        () =>
          backend.stripe.invoices.finalizeInvoice(
            draft.id,
            { auto_advance: false },
            { idempotencyKey: backend.key("finalize") },
          ),
        invoiceView,
      );
      const read = await attempt(
        () => backend.stripe.invoices.retrieve(draft.id),
        invoiceView,
      );
      const voided = await attempt(
        () =>
          backend.stripe.invoices.voidInvoice(
            draft.id,
            {},
            { idempotencyKey: backend.key("void") },
          ),
        (invoice) => ({ id: invoice.id, status: invoice.status }),
      );
      return {
        draft: {
          ...invoiceView(draft),
          finalizes_by_itself: draft.automatically_finalizes_at != null,
        },
        finalized,
        "read after finalize": read,
        voided,
        "read after void": await attempt(
          () => backend.stripe.invoices.retrieve(draft.id),
          (invoice) => ({ id: invoice.id, status: invoice.status }),
        ),
      };
    },
  },
  {
    name: "a draft with auto_advance on",
    source: "auto-advance contract test",
    async run(backend) {
      const customer = await backend.customer();
      const draft = await draftInvoice(backend, customer, {
        autoAdvance: true,
        items: [{ amount: CHARGE, description: "Differential item" }],
      });
      return {
        draft: {
          status: draft.status,
          auto_advance: draft.auto_advance,
          finalizes_later:
            (draft.automatically_finalizes_at ?? 0) > draft.created,
        },
      };
    },
  },
  {
    name: "voiding an open invoice after a transfer from balance",
    source: "void-after-transfer contract test (#572)",
    async run(backend) {
      const customer = await backend.customer();
      const draft = await draftInvoice(backend, customer, {
        autoAdvance: false,
        items: [{ amount: CHARGE, description: "Differential item" }],
      });
      await backend.stripe.invoices.finalizeInvoice(
        draft.id,
        { auto_advance: false },
        { idempotencyKey: backend.key("finalize") },
      );
      const account = await backend.transferableAccount();
      await backend.topUp(CHARGE * 2);
      const sent = await transfer(
        backend,
        { amount: CHARGE, destination: account },
        backend.key("transfer"),
      );
      return {
        void: await attempt(
          () =>
            backend.stripe.invoices.voidInvoice(
              draft.id,
              {},
              { idempotencyKey: backend.key("void") },
            ),
          (invoice) => ({ status: invoice.status }),
        ),
        "the transfer after the void": await attempt(
          () => backend.stripe.transfers.retrieve(sent.id),
          (read) => ({
            amount: read.amount,
            reversed: read.reversed,
            amount_reversed: read.amount_reversed,
          }),
        ),
      };
    },
  },
  {
    name: "pending items swept into an including invoice",
    source: "pending-invoice-items contract test (#570)",
    async run(backend) {
      const customer = await backend.customer();
      await pendingItem(backend, customer, "pending-a");
      await pendingItem(backend, customer, "pending-b");
      const swept = await includingInvoice(backend, customer);
      return {
        "the including invoice": {
          lines: await lineDescriptions(backend, swept),
        },
      };
    },
  },
  {
    name: "an item created with an invoice stays on it",
    source: "pending-invoice-items contract test (#570)",
    async run(backend) {
      const customer = await backend.customer();
      const first = await draftInvoice(backend, customer, {
        autoAdvance: false,
        items: [{ amount: 700, description: "attached-to-first" }],
      });
      await pendingItem(backend, customer, "pending-stray");
      const second = await includingInvoice(backend, customer);
      return {
        "the first invoice": {
          lines: await lineDescriptions(backend, first.id),
        },
        "the including invoice": {
          lines: await lineDescriptions(backend, second),
        },
      };
    },
  },
  {
    name: "a tied transfer after a partial reversal",
    awaitingRecording: true,
    source:
      "Issue #927: the fake counts a reversed transfer at its full amount; Stripe is not verified to net it",
    async run(backend) {
      const charge = await backend.paidCharge(CHARGE);
      const account = await backend.transferableAccount();
      const tied = (amount: number) => () =>
        transfer(
          backend,
          { amount, destination: account, source_transaction: charge },
          backend.key("transfer"),
        );
      const first = await transfer(
        backend,
        { amount: 600, destination: account, source_transaction: charge },
        backend.key("transfer"),
      );
      await backend.reverseTransfer(first.id, 300);
      return {
        "the first transfer after a reversal of 300": await attempt(
          () => backend.stripe.transfers.retrieve(first.id),
          (read) => ({
            amount: read.amount,
            reversed: read.reversed,
            amount_reversed: read.amount_reversed,
          }),
        ),
        "500 more, 800 net of the reversal": await attempt(
          tied(500),
          transferView,
        ),
        "201 more": refusal(await attempt(tied(201), transferView), [
          "type",
          "statusCode",
          "code",
          "message",
        ]),
      };
    },
  },
  {
    name: "a second tied transfer on a converted charge",
    awaitingRecording: true,
    source:
      "Issue #927: the fake caps by the settled balance transaction and words the refusal in its currency; Stripe is not verified",
    async run(backend) {
      const charge = await backend.convertedCharge(CHARGE);
      const account = await backend.transferableAccount();
      const read = await backend.stripe.charges.retrieve(charge, {
        expand: ["balance_transaction"],
      });
      const settled = read.balance_transaction as Stripe.BalanceTransaction;
      const firstAmount = Math.floor(settled.amount * 0.6);
      const rest = settled.amount - firstAmount;
      const tied = (amount: number) => () =>
        transfer(
          backend,
          { amount, destination: account, source_transaction: charge },
          backend.key("transfer"),
        );
      const euros = new Intl.NumberFormat("en", {
        style: "currency",
        currency: settled.currency.toUpperCase(),
      });
      const symbolic = (message: unknown) =>
        String(message)
          .replaceAll(euros.format(settled.amount / 100), "<settled>")
          .replaceAll(euros.format(firstAmount / 100), "<first>");
      const sized = (outcome: Observation, expected: number): Observation => {
        if (!outcome.ok) return outcome;
        const { amount, ...kept } = outcome;
        return { ...kept, amount_is_expected: amount === expected };
      };
      const firstStep = sized(
        await attempt(tied(firstAmount), transferView),
        firstAmount,
      );
      const refused = refusal(await attempt(tied(rest + 1), transferView), [
        "type",
        "statusCode",
        "code",
        "message",
      ]);
      return {
        "the charge and its settlement": {
          charge_currency: read.currency,
          charge_amount: read.amount,
          settled_currency: settled.currency,
          converted: settled.currency !== read.currency,
          settled_amount_differs: settled.amount !== read.amount,
        },
        "60 percent of the settled amount": firstStep,
        "one cent over the rest": refused.ok
          ? refused
          : {
              ok: false,
              error: {
                ...(refused.error as Record<string, unknown>),
                message: symbolic(
                  (refused.error as Record<string, unknown>).message,
                ),
              },
            },
        "the rest": sized(await attempt(tied(rest), transferView), rest),
      };
    },
  },
];
