import {
  asArray,
  asNumber,
  asRecord,
  asString,
  asStringArray,
  asStringRecord,
  type FormValue,
} from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { FakeReply, FakeRequest, RouteHandlers } from "../service";
import { idempotently } from "./idempotency";
import { recordCharge } from "./payments";
import {
  expandsTo,
  invalidRequest,
  list,
  nowInSeconds,
  ok,
  withRecord,
} from "./shared";
import type { StripeStore } from "./store";
import {
  serializeTaxRate,
  type TaxRateRecord,
  taxRatesById,
  unknownTaxRateId,
} from "./tax-rates";

/**
 * Invoices, their items and their payments.
 *
 * Two creation flows exist in the app: brand invoices create the invoice first
 * and attach items via `invoiceItems.create({ invoice })`; self-billed creator
 * invoices do the same with `pending_invoice_items_behavior: "exclude"`, so a
 * floating pending item never lands on them.
 */

export interface InvoiceItemRecord {
  id: string;
  customer: string;
  invoice: string | null;
  amount: number;
  currency: string;
  description: string | null;
  tax_rates: string[];
  created: number;
}

export interface CustomFieldRecord {
  name: string;
  value: string;
}

export interface InvoicePaymentRecord {
  id: string;
  paymentIntent: string;
  charge: string;
  status: "paid" | "canceled";
  isDefault: boolean;
}

export interface CreditNoteRecord {
  id: string;
  invoice: string;
  amount: number;
}

export interface InvoiceRecord {
  id: string;
  customer: string;
  currency: string;
  status: "draft" | "open" | "paid" | "void";
  number: string | null;
  metadata: Record<string, string>;
  collection_method: string;
  due_date: number | null;
  auto_advance: boolean;
  custom_fields: CustomFieldRecord[];
  default_tax_rates: string[];
  description: string | null;
  footer: string | null;
  amount_tax_display: AmountTaxDisplay | null;
  amount_paid: number;
  paid_out_of_band: boolean;
  payments: InvoicePaymentRecord[];
  created: number;
  finalized_at: number | null;
  sent_at: number | null;
  paid_at: number | null;
  voided_at: number | null;
}

const AMOUNT_TAX_DISPLAYS = ["exclude_tax", "include_inclusive_tax"] as const;
type AmountTaxDisplay = (typeof AMOUNT_TAX_DISPLAYS)[number];

function isAmountTaxDisplay(value: string): value is AmountTaxDisplay {
  return AMOUNT_TAX_DISPLAYS.some((display) => display === value);
}

export interface PayInvoiceOptions {
  /** `payment_method_details.type` on the charge; "card" enables `source_transaction` pinning. */
  paymentMethodType?: string;
  /** What landed on the platform balance, when Stripe converted the currency. */
  settledAmountCents?: number;
  settledCurrency?: string;
  exchangeRate?: number;
  /** Days until the payment clears onto the platform balance; 0 (the default) settles immediately. */
  fundsAvailableInDays?: number;
  /**
   * Lists a canceled card payment before the one that paid. `isDefault` marks
   * which of the two Stripe flags as the invoice's default payment.
   */
  canceledAttempt?: { isDefault: boolean };
}

export interface PaidInvoiceRefs {
  chargeId: string;
  paymentIntentId: string;
  balanceTransactionId: string;
}

type InvoiceRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.createInvoice
  | typeof STRIPE_ROUTES.getInvoice
  | typeof STRIPE_ROUTES.updateInvoice
  | typeof STRIPE_ROUTES.deleteInvoice
  | typeof STRIPE_ROUTES.finalizeInvoice
  | typeof STRIPE_ROUTES.sendInvoice
  | typeof STRIPE_ROUTES.voidInvoice
  | typeof STRIPE_ROUTES.payInvoice
  | typeof STRIPE_ROUTES.createInvoiceItem
  | typeof STRIPE_ROUTES.updateInvoiceItem
  | typeof STRIPE_ROUTES.deleteInvoiceItem
  | typeof STRIPE_ROUTES.listInvoicePayments
>;

export function itemsFor(
  store: StripeStore,
  invoiceId: string,
): InvoiceItemRecord[] {
  return [...store.invoiceItems.values()].filter(
    (item) => item.invoice === invoiceId,
  );
}

/** Never both, a line with its own rates opts out of the invoice default. */
function effectiveRates(
  store: StripeStore,
  item: InvoiceItemRecord,
  invoice: InvoiceRecord,
): TaxRateRecord[] {
  const ids =
    item.tax_rates.length > 0 ? item.tax_rates : invoice.default_tax_rates;
  return taxRatesById(store, ids);
}

interface RateTaxAmount {
  rate: TaxRateRecord;
  amount: number;
  taxableAmount: number;
}

/** Both round to the nearest cent, which is what Stripe's own tax calculation does. */
function lineTaxAmounts(
  amount: number,
  rates: TaxRateRecord[],
): RateTaxAmount[] {
  return rates.map((rate) => {
    if (rate.inclusive) {
      const tax = Math.round(
        (amount * rate.percentage) / (100 + rate.percentage),
      );
      return { rate, amount: tax, taxableAmount: amount - tax };
    }
    const tax = Math.round((amount * rate.percentage) / 100);
    return { rate, amount: tax, taxableAmount: amount };
  });
}

interface InvoiceTaxTotals {
  subtotal: number;
  subtotalExcludingTax: number;
  total: number;
  totalExcludingTax: number;
  totalTaxes: RateTaxAmount[];
  lines: { item: InvoiceItemRecord; taxes: RateTaxAmount[] }[];
}

function computeInvoiceTaxTotals(
  store: StripeStore,
  invoice: InvoiceRecord,
): InvoiceTaxTotals {
  const lines: { item: InvoiceItemRecord; taxes: RateTaxAmount[] }[] = [];
  const totalsByRate = new Map<string, RateTaxAmount>();

  let subtotal = 0;
  let inclusiveTaxTotal = 0;
  let exclusiveTaxTotal = 0;

  for (const item of itemsFor(store, invoice.id)) {
    subtotal += item.amount;
    const taxes = lineTaxAmounts(
      item.amount,
      effectiveRates(store, item, invoice),
    );
    lines.push({ item, taxes });

    for (const tax of taxes) {
      if (tax.rate.inclusive) {
        inclusiveTaxTotal += tax.amount;
      } else {
        exclusiveTaxTotal += tax.amount;
      }

      const existing = totalsByRate.get(tax.rate.id);
      if (existing) {
        existing.amount += tax.amount;
        existing.taxableAmount += tax.taxableAmount;
      } else {
        totalsByRate.set(tax.rate.id, { ...tax });
      }
    }
  }

  const subtotalExcludingTax = subtotal - inclusiveTaxTotal;

  return {
    subtotal,
    subtotalExcludingTax,
    total: subtotal + exclusiveTaxTotal,
    totalExcludingTax: subtotalExcludingTax,
    totalTaxes: [...totalsByRate.values()],
    lines,
  };
}

function invoiceTotal(store: StripeStore, invoice: InvoiceRecord): number {
  return computeInvoiceTaxTotals(store, invoice).total;
}

/** The draft-to-open transition, which assigns the number and the URLs. */
export function finalizeDraft(invoice: InvoiceRecord): void {
  invoice.status = "open";
  invoice.finalized_at = nowInSeconds();
  invoice.number = `FAKE-${invoice.id.replace("in_", "")}`;
}

function serializeTax(tax: RateTaxAmount): Record<string, unknown> {
  return {
    amount: tax.amount,
    tax_behavior: tax.rate.inclusive ? "inclusive" : "exclusive",
    tax_rate_details: { tax_rate: tax.rate.id },
    taxability_reason: "standard_rated",
    taxable_amount: tax.taxableAmount,
    type: "tax_rate_details",
  };
}

function serializeLine(
  item: InvoiceItemRecord,
  taxes: RateTaxAmount[],
): Record<string, unknown> {
  return {
    id: item.id,
    object: "line_item",
    amount: item.amount,
    currency: item.currency,
    description: item.description,
    quantity: 1,
    invoice: item.invoice,
    livemode: false,
    metadata: {},
    discountable: true,
    taxes: taxes.map(serializeTax),
    pricing: null,
    parent: {
      type: "invoice_item_details",
      invoice_item_details: {
        invoice_item: item.id,
        proration: false,
        proration_details: null,
        subscription: null,
      },
      subscription_item_details: null,
    },
  };
}

function serializePayment(
  invoice: InvoiceRecord,
  payment: InvoicePaymentRecord,
  options: { expandPaymentIntent: boolean },
): Record<string, unknown> {
  return {
    id: payment.id,
    object: "invoice_payment",
    invoice: invoice.id,
    is_default: payment.isDefault,
    livemode: false,
    status: payment.status,
    amount_paid: invoice.amount_paid,
    currency: invoice.currency,
    payment: {
      type: "payment_intent",
      payment_intent: options.expandPaymentIntent
        ? {
            id: payment.paymentIntent,
            object: "payment_intent",
            status: "succeeded",
            latest_charge: payment.charge,
            livemode: false,
          }
        : payment.paymentIntent,
    },
  };
}

function creditedAmount(store: StripeStore, invoice: InvoiceRecord): number {
  let sum = 0;
  for (const note of store.creditNotes.values()) {
    if (note.invoice === invoice.id) {
      sum += note.amount;
    }
  }
  return sum;
}

export function createCreditNote(
  store: StripeStore,
  invoiceId: string,
  amount: number,
): { id: string } | { error: string } {
  const invoice = store.invoices.get(invoiceId);
  if (invoice === undefined || invoice.status !== "paid") {
    return { error: `Invoice ${invoiceId} is not paid.` };
  }
  if (creditedAmount(store, invoice) + amount > invoiceTotal(store, invoice)) {
    return { error: "Credit notes cannot exceed the invoice total." };
  }
  const id = store.nextId("cn");
  store.creditNotes.set(id, { id, invoice: invoice.id, amount });
  return { id };
}

/** Stripe finalizes a one-off draft with `auto_advance` one hour after creation. */
const AUTO_FINALIZE_DELAY_SECONDS = 60 * 60;

export function serializeInvoice(
  store: StripeStore,
  invoice: InvoiceRecord,
  request?: FakeRequest,
): Record<string, unknown> {
  const totals = computeInvoiceTaxTotals(store, invoice);
  const expandPaymentIntent =
    request !== undefined && expandsTo(request, "payment_intent");

  return {
    id: invoice.id,
    object: "invoice",
    created: invoice.created,
    customer: invoice.customer,
    currency: invoice.currency,
    status: invoice.status,
    number: invoice.number,
    metadata: invoice.metadata,
    collection_method: invoice.collection_method,
    due_date: invoice.due_date,
    auto_advance: invoice.auto_advance,
    automatically_finalizes_at:
      invoice.status === "draft" && invoice.auto_advance
        ? invoice.created + AUTO_FINALIZE_DELAY_SECONDS
        : null,
    custom_fields: invoice.custom_fields.length ? invoice.custom_fields : null,
    description: invoice.description,
    footer: invoice.footer,
    rendering:
      invoice.amount_tax_display === null
        ? null
        : {
            amount_tax_display: invoice.amount_tax_display,
            pdf: null,
            template: null,
            template_version: null,
          },
    default_tax_rates: taxRatesById(store, invoice.default_tax_rates).map(
      serializeTaxRate,
    ),
    subtotal: totals.subtotal,
    subtotal_excluding_tax: totals.subtotalExcludingTax,
    total: totals.total,
    total_excluding_tax: totals.totalExcludingTax,
    total_taxes: totals.totalTaxes.map(serializeTax),
    amount_due: totals.total,
    post_payment_credit_notes_amount: creditedAmount(store, invoice),
    pre_payment_credit_notes_amount: 0,
    amount_paid: invoice.amount_paid,
    amount_remaining: invoice.status === "paid" ? 0 : totals.total,
    paid_out_of_band: invoice.paid_out_of_band,
    attempted: invoice.payments.length > 0,
    livemode: false,
    hosted_invoice_url:
      invoice.status === "draft"
        ? null
        : `https://fake.stripe.local/invoices/${invoice.id}`,
    invoice_pdf:
      invoice.status === "draft"
        ? null
        : `https://fake.stripe.local/invoices/${invoice.id}.pdf`,
    status_transitions: {
      finalized_at: invoice.finalized_at,
      marked_uncollectible_at: null,
      paid_at: invoice.paid_at,
      voided_at: invoice.voided_at,
    },
    lines: list(
      totals.lines.map(({ item, taxes }) => serializeLine(item, taxes)),
      `/v1/invoices/${invoice.id}/lines`,
    ),
    payments: list(
      invoice.payments.map((payment) =>
        serializePayment(invoice, payment, { expandPaymentIntent }),
      ),
      `/v1/invoices/${invoice.id}/payments`,
    ),
  };
}

/**
 * Marks an open invoice paid the way a card payment would: a PaymentIntent, a
 * Charge (with `payment_method_details` and a BalanceTransaction) and an
 * InvoicePayment entry, so the settlement reader in
 * `src/features/payouts/settlement.ts` can walk
 * payments -> payment_intent -> latest_charge -> balance_transaction.
 *
 * Status is the caller's business: the route handler rejects anything that is
 * not open, the control plane finalizes a draft first.
 */
export function settleInvoice(
  store: StripeStore,
  invoice: InvoiceRecord,
  options: PayInvoiceOptions = {},
): PaidInvoiceRefs {
  const total = invoiceTotal(store, invoice);
  const { chargeId, balanceTransactionId } = recordCharge(store, {
    idPrefix: "ch",
    amount: total,
    currency: invoice.currency,
    paymentMethodType: options.paymentMethodType ?? "card",
    transactionType: "charge",
    settledAmount: options.settledAmountCents,
    settledCurrency: options.settledCurrency,
    exchangeRate: options.exchangeRate,
    fundsAvailableInDays: options.fundsAvailableInDays,
  });
  const paymentIntentId = store.nextId("pi");

  if (options.canceledAttempt) {
    const canceled = recordCharge(store, {
      idPrefix: "ch",
      amount: total,
      currency: invoice.currency,
      paymentMethodType: "card",
      transactionType: "charge",
    });
    invoice.payments.push({
      id: store.nextId("inpay"),
      paymentIntent: store.nextId("pi"),
      charge: canceled.chargeId,
      status: "canceled",
      isDefault: options.canceledAttempt.isDefault,
    });
  }

  const charge = store.charges.get(chargeId);
  if (charge !== undefined) {
    charge.payment_intent = paymentIntentId;
  }
  invoice.status = "paid";
  invoice.amount_paid = total;
  invoice.paid_at = nowInSeconds();
  invoice.payments.push({
    id: store.nextId("inpay"),
    paymentIntent: paymentIntentId,
    charge: chargeId,
    status: "paid",
    isDefault: !options.canceledAttempt?.isDefault,
  });

  return { chargeId, paymentIntentId, balanceTransactionId };
}

export interface StripeInvoiceSeed {
  customer: string;
  amountCents?: number;
  currency?: string;
  status?: "open" | "paid" | "void";
  description?: string | null;
}

/**
 * Plants a finalized invoice (with one line item) directly in the store, the
 * way `activateCampaign` would have created it through the API. Scenario seeds
 * that write app rows straight to the database use this so the Stripe id on
 * the row resolves against the fake; `status: "paid"` settles it and `status: "void"` voids it.
 */
export function seedInvoice(
  store: StripeStore,
  seed: StripeInvoiceSeed,
): string {
  const created = nowInSeconds();
  const invoice: InvoiceRecord = {
    id: store.nextId("in"),
    customer: seed.customer,
    currency: (seed.currency ?? "eur").toLowerCase(),
    status: "draft",
    number: null,
    metadata: {},
    collection_method: "send_invoice",
    due_date: created + 30 * 24 * 60 * 60,
    auto_advance: false,
    custom_fields: [],
    description: null,
    footer: null,
    amount_tax_display: null,
    default_tax_rates: [],
    amount_paid: 0,
    paid_out_of_band: false,
    payments: [],
    created,
    finalized_at: null,
    sent_at: null,
    paid_at: null,
    voided_at: null,
  };
  store.invoices.set(invoice.id, invoice);

  const item: InvoiceItemRecord = {
    id: store.nextId("ii"),
    customer: seed.customer,
    invoice: invoice.id,
    amount: seed.amountCents ?? 50_000,
    currency: invoice.currency,
    description: seed.description ?? null,
    tax_rates: [],
    created,
  };
  store.invoiceItems.set(item.id, item);

  finalizeDraft(invoice);
  if (seed.status === "paid") {
    settleInvoice(store, invoice);
  }
  if (seed.status === "void") {
    invoice.status = "void";
    invoice.voided_at = nowInSeconds();
  }

  return invoice.id;
}

/**
 * The settlement options the control plane sets are also readable off the wire,
 * so a spec paying through the SDK can express a converted settlement without
 * reaching for the control plane. Real Stripe ignores these parameters.
 */
function payOptions(request: FakeRequest): PayInvoiceOptions {
  return {
    paymentMethodType: asString(request.input.payment_method_type),
    settledAmountCents: asNumber(request.input.settled_amount),
    settledCurrency: asString(request.input.settled_currency),
    exchangeRate: asNumber(request.input.exchange_rate),
    fundsAvailableInDays: asNumber(request.input.funds_available_in_days),
  };
}

function withInvoice(
  store: StripeStore,
  id: string,
  handle: (invoice: InvoiceRecord) => FakeReply,
): FakeReply {
  return withRecord(store.invoices, id, "invoice", handle);
}

/**
 * Shared between create and update. The SDK encodes an `Emptyable<Array<T>>`
 * cleared with `""` as the literal string `""` once form-decoded, which is not
 * an object `asArray` can iterate, so it collapses to an empty list the same
 * as when the field is simply absent.
 */
function parseCustomFields(value: FormValue | undefined): CustomFieldRecord[] {
  return asArray(value).flatMap((field) => {
    const record = asRecord(field);
    const name = asString(record.name);
    const fieldValue = asString(record.value);
    return name && fieldValue ? [{ name, value: fieldValue }] : [];
  });
}

/**
 * `default_tax_rates` and an item's `tax_rates` are `Emptyable<Array<string>>`
 * too, but their cleared `""` would otherwise pass `asStringArray`'s type
 * filter as a one-element array containing the empty string.
 */
function parseTaxRateIds(value: FormValue | undefined): string[] {
  return value === "" ? [] : asStringArray(value);
}

function serializeInvoiceItem(
  store: StripeStore,
  item: InvoiceItemRecord,
): Record<string, unknown> {
  return {
    id: item.id,
    object: "invoiceitem",
    customer: item.customer,
    invoice: item.invoice,
    amount: item.amount,
    currency: item.currency,
    description: item.description,
    created: item.created,
    livemode: false,
    metadata: {},
    quantity: 1,
    tax_rates: taxRatesById(store, item.tax_rates).map(serializeTaxRate),
  };
}

export function invoiceRoutes(store: StripeStore): InvoiceRoutes {
  return {
    [STRIPE_ROUTES.createInvoice]: (request) => {
      const customerId = asString(request.input.customer);
      const defaultTaxRates = parseTaxRateIds(request.input.default_tax_rates);
      const unknownTaxRate = unknownTaxRateId(store, defaultTaxRates);
      const pendingBehavior = asString(
        request.input.pending_invoice_items_behavior,
      );
      const amountTaxDisplay = asString(
        asRecord(request.input.rendering).amount_tax_display,
      );

      if (!customerId) {
        return invalidRequest("Missing required param: customer.");
      }
      if (unknownTaxRate) {
        return invalidRequest(`No such tax rate: '${unknownTaxRate}'`);
      }
      if (
        pendingBehavior !== undefined &&
        pendingBehavior !== "include" &&
        pendingBehavior !== "exclude"
      ) {
        return invalidRequest(
          `Invalid pending_invoice_items_behavior: '${pendingBehavior}'`,
        );
      }

      if (
        amountTaxDisplay !== undefined &&
        amountTaxDisplay !== "" &&
        !isAmountTaxDisplay(amountTaxDisplay)
      ) {
        return invalidRequest(
          `Invalid rendering[amount_tax_display]: must be one of ${AMOUNT_TAX_DISPLAYS.join(" or ")}`,
        );
      }

      const collectionMethod =
        asString(request.input.collection_method) ?? "charge_automatically";
      const daysUntilDue = asNumber(request.input.days_until_due);
      if (
        collectionMethod === "send_invoice" &&
        asNumber(request.input.due_date) === undefined &&
        daysUntilDue === undefined
      ) {
        return invalidRequest(
          "If invoice collection method is 'send_invoice', you must specify 'due_date' or 'days_until_due'.",
        );
      }

      return withRecord(store.customers, customerId, "customer", (customer) => {
        const created = nowInSeconds();
        const invoice: InvoiceRecord = {
          id: store.nextId("in"),
          customer: customer.id,
          currency: (asString(request.input.currency) ?? "eur").toLowerCase(),
          status: "draft",
          number: null,
          metadata: asStringRecord(request.input.metadata),
          collection_method: collectionMethod,
          due_date:
            asNumber(request.input.due_date) ??
            (daysUntilDue !== undefined
              ? created + daysUntilDue * 24 * 60 * 60
              : null),
          auto_advance: request.input.auto_advance === "true",
          custom_fields: parseCustomFields(request.input.custom_fields),
          description: asString(request.input.description) ?? null,
          footer: asString(request.input.footer) ?? null,
          amount_tax_display:
            amountTaxDisplay && isAmountTaxDisplay(amountTaxDisplay)
              ? amountTaxDisplay
              : null,
          default_tax_rates: defaultTaxRates,
          amount_paid: 0,
          paid_out_of_band: false,
          payments: [],
          created,
          finalized_at: null,
          sent_at: null,
          paid_at: null,
          voided_at: null,
        };
        store.invoices.set(invoice.id, invoice);

        if (pendingBehavior === "include") {
          for (const item of store.invoiceItems.values()) {
            if (item.customer === customer.id && item.invoice === null) {
              item.invoice = invoice.id;
            }
          }
        }

        return ok(serializeInvoice(store, invoice, request));
      });
    },

    [STRIPE_ROUTES.getInvoice]: (request) =>
      withInvoice(store, request.params.id, (invoice) =>
        ok(serializeInvoice(store, invoice, request)),
      ),

    [STRIPE_ROUTES.updateInvoice]: (request) =>
      idempotently(store.idempotency, request, () =>
        withInvoice(store, request.params.id, (invoice) => {
          if (invoice.status !== "draft") {
            return invalidRequest(
              `Invoice ${invoice.id} is no longer a draft and cannot be modified.`,
            );
          }

          if (request.input.default_tax_rates !== undefined) {
            const defaultTaxRates = parseTaxRateIds(
              request.input.default_tax_rates,
            );
            const unknownTaxRate = unknownTaxRateId(store, defaultTaxRates);
            if (unknownTaxRate) {
              return invalidRequest(`No such tax rate: '${unknownTaxRate}'`);
            }
            invoice.default_tax_rates = defaultTaxRates;
          }

          if (request.input.custom_fields !== undefined) {
            invoice.custom_fields = parseCustomFields(
              request.input.custom_fields,
            );
          }

          const description = asString(request.input.description);
          if (description !== undefined) {
            invoice.description = description;
          }

          if (request.input.footer !== undefined) {
            invoice.footer = asString(request.input.footer) || null;
          }

          if (request.input.metadata !== undefined) {
            invoice.metadata = asStringRecord(request.input.metadata);
          }

          const dueDate = asNumber(request.input.due_date);
          if (dueDate !== undefined) {
            invoice.due_date = dueDate;
          }

          if (request.input.auto_advance !== undefined) {
            invoice.auto_advance = request.input.auto_advance === "true";
          }

          return ok(serializeInvoice(store, invoice, request));
        }),
      ),

    [STRIPE_ROUTES.deleteInvoice]: (request) =>
      withInvoice(store, request.params.id, (invoice) => {
        if (invoice.status !== "draft") {
          return invalidRequest(
            `You can only delete draft invoices. Invoice ${invoice.id} is ${invoice.status}.`,
          );
        }

        for (const item of itemsFor(store, invoice.id)) {
          store.invoiceItems.delete(item.id);
        }
        store.invoices.delete(invoice.id);

        return ok({ id: invoice.id, object: "invoice", deleted: true });
      }),

    [STRIPE_ROUTES.finalizeInvoice]: (request) =>
      idempotently(store.idempotency, request, () =>
        withInvoice(store, request.params.id, (invoice) => {
          if (invoice.status !== "draft") {
            return invalidRequest(
              `Invoice ${invoice.id} is already finalized.`,
            );
          }

          finalizeDraft(invoice);

          if (request.input.auto_advance !== undefined) {
            invoice.auto_advance = request.input.auto_advance === "true";
          }

          return ok(serializeInvoice(store, invoice, request));
        }),
      ),

    [STRIPE_ROUTES.sendInvoice]: (request) =>
      idempotently(store.idempotency, request, () =>
        withInvoice(store, request.params.id, (invoice) => {
          if (invoice.status === "draft") {
            finalizeDraft(invoice);
          }

          invoice.sent_at = nowInSeconds();

          return ok(serializeInvoice(store, invoice, request));
        }),
      ),

    [STRIPE_ROUTES.voidInvoice]: (request) =>
      withInvoice(store, request.params.id, (invoice) => {
        if (invoice.status !== "open") {
          return invalidRequest(
            `You can only void open invoices. Invoice ${invoice.id} is ${invoice.status}.`,
          );
        }

        invoice.status = "void";
        invoice.voided_at = nowInSeconds();

        return ok(serializeInvoice(store, invoice, request));
      }),

    [STRIPE_ROUTES.payInvoice]: (request) =>
      withInvoice(store, request.params.id, (invoice) => {
        if (invoice.status !== "open") {
          return invalidRequest(
            `Invoice ${invoice.id} cannot be paid: its status is ${invoice.status}.`,
          );
        }

        if (request.input.paid_out_of_band === "true") {
          invoice.status = "paid";
          invoice.paid_out_of_band = true;
          invoice.paid_at = nowInSeconds();
        } else {
          settleInvoice(store, invoice, payOptions(request));
        }

        return ok(serializeInvoice(store, invoice, request));
      }),

    [STRIPE_ROUTES.createInvoiceItem]: (request) => {
      const customerId = asString(request.input.customer);
      const amount = asNumber(request.input.amount);
      const currency = asString(request.input.currency);
      const taxRates = asStringArray(request.input.tax_rates);
      const unknownTaxRate = unknownTaxRateId(store, taxRates);

      if (!customerId) {
        return invalidRequest("Missing required param: customer.");
      }
      if (amount === undefined || !currency) {
        return invalidRequest("Missing required param: amount or currency.");
      }
      if (unknownTaxRate) {
        return invalidRequest(`No such tax rate: '${unknownTaxRate}'`);
      }

      return withRecord(store.customers, customerId, "customer", (customer) => {
        const invoiceId = asString(request.input.invoice) ?? null;

        if (invoiceId !== null) {
          const invoice = store.invoices.get(invoiceId);
          if (!invoice) {
            return invalidRequest(`No such invoice: '${invoiceId}'`);
          }
          if (invoice.status !== "draft") {
            return invalidRequest(
              `Invoice ${invoiceId} is no longer a draft and cannot be modified.`,
            );
          }
        }

        const item: InvoiceItemRecord = {
          id: store.nextId("ii"),
          customer: customer.id,
          invoice: invoiceId,
          amount,
          currency: currency.toLowerCase(),
          description: asString(request.input.description) ?? null,
          tax_rates: taxRates,
          created: nowInSeconds(),
        };
        store.invoiceItems.set(item.id, item);

        return ok(serializeInvoiceItem(store, item));
      });
    },

    [STRIPE_ROUTES.updateInvoiceItem]: (request) =>
      withRecord(
        store.invoiceItems,
        request.params.id,
        "invoiceitem",
        (item) => {
          const invoice = item.invoice
            ? store.invoices.get(item.invoice)
            : undefined;
          if (invoice && invoice.status !== "draft") {
            return invalidRequest(
              `Invoice ${invoice.id} is no longer a draft and cannot be modified.`,
            );
          }

          const taxRates =
            request.input.tax_rates !== undefined
              ? parseTaxRateIds(request.input.tax_rates)
              : item.tax_rates;
          const unknownTaxRate = unknownTaxRateId(store, taxRates);
          if (unknownTaxRate) {
            return invalidRequest(`No such tax rate: '${unknownTaxRate}'`);
          }

          const amount = asNumber(request.input.amount);
          if (amount !== undefined) {
            item.amount = amount;
          }

          const description = asString(request.input.description);
          if (description !== undefined) {
            item.description = description;
          }

          item.tax_rates = taxRates;

          return ok(serializeInvoiceItem(store, item));
        },
      ),

    [STRIPE_ROUTES.deleteInvoiceItem]: (request) =>
      withRecord(
        store.invoiceItems,
        request.params.id,
        "invoiceitem",
        (item) => {
          const invoice = item.invoice
            ? store.invoices.get(item.invoice)
            : undefined;
          if (invoice && invoice.status !== "draft") {
            return invalidRequest(
              `Invoice ${invoice.id} is no longer a draft and cannot be modified.`,
            );
          }

          store.invoiceItems.delete(item.id);

          return ok({ id: item.id, object: "invoiceitem", deleted: true });
        },
      ),

    [STRIPE_ROUTES.listInvoicePayments]: (request) => {
      const paymentIntent = asString(
        asRecord(request.input.payment).payment_intent,
      );
      const data = [...store.invoices.values()].flatMap((invoice) =>
        invoice.payments
          .filter((payment) => payment.paymentIntent === paymentIntent)
          .map((payment) =>
            serializePayment(invoice, payment, { expandPaymentIntent: false }),
          ),
      );
      return ok(list(data, "/v1/invoice_payments"));
    },
  };
}
