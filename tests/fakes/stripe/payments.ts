import { STRIPE_ROUTES } from "../routes";
import type { RouteHandlers } from "../service";
import { expandsTo, nowInSeconds, ok, withRecord } from "./shared";
import type { StripeStore } from "./store";

/** The platform balance, balance transactions and charges. */

export interface BalanceAmount {
  amount: number;
  currency: string;
}

export interface BalanceTransactionRecord {
  id: string;
  amount: number;
  currency: string;
  exchange_rate: number | null;
  created: number;
  available_on: number;
  type: string;
  source: string;
}

export interface ChargeRecord {
  id: string;
  amount: number;
  currency: string;
  /** `payment_method_details.type`; null for connected-account destination payments. */
  payment_method_type: string | null;
  balance_transaction: string;
  created: number;
  amount_refunded: number;
  payment_intent: string | null;
}

type PaymentRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.getBalance
  | typeof STRIPE_ROUTES.getBalanceTransaction
  | typeof STRIPE_ROUTES.getCharge
>;

export interface ChargeDraft {
  /** `ch` for a card charge, `py` for a connected account's destination payment. */
  idPrefix: string;
  amount: number;
  currency: string;
  /** `payment_method_details.type`; null for destination payments. */
  paymentMethodType: string | null;
  /** Balance-transaction type: "charge" on the platform, "payment" on the destination. */
  transactionType: string;
  /** What landed on the balance, when Stripe converted the currency. */
  settledAmount?: number;
  settledCurrency?: string;
  exchangeRate?: number | null;
  /** Days until the funds clear onto the balance; 0 (the default) settles immediately. */
  fundsAvailableInDays?: number;
}

/**
 * A charge and the BalanceTransaction it settles into. Both money paths create
 * this pair — an invoice payment on the platform, a transfer's payment on the
 * destination account — and it is the chain
 * `src/features/payouts/settlement.ts` walks, so it exists exactly once.
 */
export function recordCharge(
  store: StripeStore,
  draft: ChargeDraft,
): { chargeId: string; balanceTransactionId: string } {
  const chargeId = store.nextId(draft.idPrefix);
  const balanceTransactionId = store.nextId("txn");
  const created = nowInSeconds();

  store.balanceTransactions.set(balanceTransactionId, {
    id: balanceTransactionId,
    amount: draft.settledAmount ?? draft.amount,
    currency: (draft.settledCurrency ?? draft.currency).toLowerCase(),
    exchange_rate: draft.exchangeRate ?? null,
    created,
    available_on: created + (draft.fundsAvailableInDays ?? 0) * 24 * 60 * 60,
    type: draft.transactionType,
    source: chargeId,
  });

  store.charges.set(chargeId, {
    id: chargeId,
    amount: draft.amount,
    currency: draft.currency,
    payment_method_type: draft.paymentMethodType,
    balance_transaction: balanceTransactionId,
    created,
    amount_refunded: 0,
    payment_intent: null,
  });

  return { chargeId, balanceTransactionId };
}

export function refundCharge(
  store: StripeStore,
  id: string,
  amount: number,
): string | null {
  const charge = store.charges.get(id);
  if (charge === undefined) {
    return `No such charge: ${id}.`;
  }
  if (charge.amount_refunded + amount > charge.amount) {
    return "Refund exceeds the unrefunded amount of the charge.";
  }
  charge.amount_refunded += amount;
  return null;
}

export function setBalance(
  store: StripeStore,
  available: BalanceAmount[],
): void {
  store.balanceAvailable = available.map((entry) => ({
    amount: entry.amount,
    currency: entry.currency.toLowerCase(),
  }));
}

export function setBalancePending(
  store: StripeStore,
  pending: BalanceAmount[],
): void {
  store.balancePending = pending.map((entry) => ({
    amount: entry.amount,
    currency: entry.currency.toLowerCase(),
  }));
}

export function serializeBalanceTransaction(
  transaction: BalanceTransactionRecord,
): Record<string, unknown> {
  return {
    id: transaction.id,
    object: "balance_transaction",
    amount: transaction.amount,
    currency: transaction.currency,
    exchange_rate: transaction.exchange_rate,
    created: transaction.created,
    available_on: transaction.available_on,
    fee: 0,
    fee_details: [],
    net: transaction.amount,
    status: transaction.available_on > nowInSeconds() ? "pending" : "available",
    type: transaction.type,
    reporting_category: transaction.type,
    source: transaction.source,
    description: null,
  };
}

export function paymentRoutes(store: StripeStore): PaymentRoutes {
  return {
    [STRIPE_ROUTES.getBalance]: () =>
      ok({
        object: "balance",
        available: store.balanceAvailable.map((entry) => ({
          amount: entry.amount,
          currency: entry.currency,
          source_types: { card: entry.amount },
        })),
        pending: store.balancePending.map((entry) => ({
          amount: entry.amount,
          currency: entry.currency,
          source_types: { card: entry.amount },
        })),
        livemode: false,
      }),

    [STRIPE_ROUTES.getBalanceTransaction]: (request) =>
      withRecord(
        store.balanceTransactions,
        request.params.id,
        "balance transaction",
        (transaction) => ok(serializeBalanceTransaction(transaction)),
      ),

    [STRIPE_ROUTES.getCharge]: (request) =>
      withRecord(store.charges, request.params.id, "charge", (charge) => {
        const balanceTransaction = store.balanceTransactions.get(
          charge.balance_transaction,
        );

        return ok({
          id: charge.id,
          object: "charge",
          amount: charge.amount,
          currency: charge.currency,
          created: charge.created,
          livemode: false,
          paid: true,
          status: "succeeded",
          amount_refunded: charge.amount_refunded,
          refunded: charge.amount_refunded >= charge.amount,
          payment_intent: charge.payment_intent,
          payment_method_details: charge.payment_method_type
            ? {
                type: charge.payment_method_type,
                ...(charge.payment_method_type === "card"
                  ? { card: { brand: "visa" } }
                  : {}),
              }
            : null,
          balance_transaction:
            expandsTo(request, "balance_transaction") && balanceTransaction
              ? serializeBalanceTransaction(balanceTransaction)
              : charge.balance_transaction,
        });
      }),
  };
}
