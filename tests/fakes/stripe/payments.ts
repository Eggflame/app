import { STRIPE_ROUTES } from "../routes";
import type { RouteHandlers } from "../service";
import { expandsTo, ok, withRecord } from "./shared";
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
}

type PaymentRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.getBalance
  | typeof STRIPE_ROUTES.getBalanceTransaction
  | typeof STRIPE_ROUTES.getCharge
>;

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
    available_on: transaction.created,
    fee: 0,
    fee_details: [],
    net: transaction.amount,
    status: "available",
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
        pending: [],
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
