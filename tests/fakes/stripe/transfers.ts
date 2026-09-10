import { asNumber, asString, asStringRecord } from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { FakeRequest, RouteHandlers } from "../service";
import { recordCharge } from "./payments";
import {
  expandsTo,
  invalidRequest,
  list,
  nowInSeconds,
  ok,
  stripeError,
  withRecord,
} from "./shared";
import type { StripeStore } from "./store";

/**
 * Transfers to connected accounts. Creating one also creates the
 * destination-side payment (a `py_` charge) and its BalanceTransaction, which
 * is what `readCreatorSettlement` in `src/features/payouts/settlement.ts`
 * walks. When the destination account's currency differs from the transfer's,
 * the account's seeded `fxRate` converts the destination amount, so
 * cross-currency payouts are expressible per test.
 */

export interface TransferRecord {
  id: string;
  amount: number;
  currency: string;
  destination: string;
  destination_payment: string;
  source_transaction: string | null;
  metadata: Record<string, string>;
  created: number;
}

type TransferRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.createTransfer
  | typeof STRIPE_ROUTES.getTransfer
  | typeof STRIPE_ROUTES.updateTransfer
>;

function serializeDestinationPayment(
  store: StripeStore,
  paymentId: string,
): Record<string, unknown> | string {
  const payment = store.charges.get(paymentId);
  if (!payment) {
    return paymentId;
  }

  return {
    id: payment.id,
    object: "charge",
    amount: payment.amount,
    currency: payment.currency,
    balance_transaction: payment.balance_transaction,
    created: payment.created,
    livemode: false,
    paid: true,
    status: "succeeded",
  };
}

function serializeTransfer(
  store: StripeStore,
  transfer: TransferRecord,
  request: FakeRequest,
): Record<string, unknown> {
  return {
    id: transfer.id,
    object: "transfer",
    amount: transfer.amount,
    amount_reversed: 0,
    balance_transaction: null,
    created: transfer.created,
    currency: transfer.currency,
    description: null,
    destination: transfer.destination,
    destination_payment: expandsTo(request, "destination_payment")
      ? serializeDestinationPayment(store, transfer.destination_payment)
      : transfer.destination_payment,
    livemode: false,
    metadata: transfer.metadata,
    reversals: list([], `/v1/transfers/${transfer.id}/reversals`),
    reversed: false,
    source_transaction: transfer.source_transaction,
    transfer_group: null,
  };
}

export function transferRoutes(store: StripeStore): TransferRoutes {
  return {
    [STRIPE_ROUTES.createTransfer]: (request) => {
      const amount = asNumber(request.input.amount);
      const currency = asString(request.input.currency);
      const destination = asString(request.input.destination);

      if (amount === undefined || !currency || !destination) {
        return invalidRequest(
          "Missing required param: amount, currency or destination.",
        );
      }

      const account = store.accounts.get(destination);
      if (!account) {
        return invalidRequest(`No such destination: '${destination}'`);
      }

      const balanceEntry = store.balanceAvailable.find(
        (b) => b.currency === currency.toLowerCase(),
      );
      if ((balanceEntry?.amount ?? 0) < amount) {
        return stripeError(
          400,
          "invalid_request_error",
          "You have insufficient available funds in your Stripe account for this transfer.",
          "balance_insufficient",
        );
      }

      const converted = account.currency !== currency.toLowerCase();
      const fxRate = converted ? account.fxRate : null;
      const destinationAmount = converted
        ? Math.round(amount * account.fxRate)
        : amount;

      const { chargeId: paymentId } = recordCharge(store, {
        idPrefix: "py",
        amount: destinationAmount,
        currency: account.currency,
        paymentMethodType: null,
        transactionType: "payment",
        exchangeRate: fxRate,
      });

      const transfer: TransferRecord = {
        id: store.nextId("tr"),
        amount,
        currency: currency.toLowerCase(),
        destination,
        destination_payment: paymentId,
        source_transaction: asString(request.input.source_transaction) ?? null,
        metadata: asStringRecord(request.input.metadata),
        created: nowInSeconds(),
      };
      store.transfers.set(transfer.id, transfer);

      return ok(serializeTransfer(store, transfer, request));
    },

    [STRIPE_ROUTES.getTransfer]: (request) =>
      withRecord(store.transfers, request.params.id, "transfer", (transfer) =>
        ok(serializeTransfer(store, transfer, request)),
      ),

    [STRIPE_ROUTES.updateTransfer]: (request) =>
      withRecord(store.transfers, request.params.id, "transfer", (transfer) => {
        if (request.input.metadata !== undefined) {
          transfer.metadata = {
            ...transfer.metadata,
            ...asStringRecord(request.input.metadata),
          };
        }

        return ok(serializeTransfer(store, transfer, request));
      }),
  };
}
