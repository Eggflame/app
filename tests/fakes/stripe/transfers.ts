import { asNumber, asRecord, asString, asStringRecord } from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { FakeReply, FakeRequest, RouteHandlers } from "../service";
import type { AccountRecord } from "./accounts";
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
 * Transfers to connected accounts. Transfers tied to a charge may add up to
 * what the charge settled on the platform balance, in that currency. Creating
 * one also creates the destination-side payment (a `py_` charge) and its BalanceTransaction, which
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
  amount_reversed: number;
}

type TransferRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.createTransfer
  | typeof STRIPE_ROUTES.listTransfers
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
    amount_reversed: transfer.amount_reversed,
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
    reversed: transfer.amount_reversed >= transfer.amount,
    source_transaction: transfer.source_transaction,
    transfer_group: null,
  };
}

export interface IdempotentTransferOutcome {
  fingerprint: string;
  reply: FakeReply;
}

function fingerprint(request: FakeRequest): string {
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(sorted);
    }
    if (typeof value === "object" && value !== null) {
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => [key, sorted(entry)]),
      );
    }
    return value;
  };
  return JSON.stringify(sorted(request.input));
}

function idempotently(
  store: StripeStore,
  request: FakeRequest,
  execute: () => FakeReply,
): FakeReply {
  const key = request.headers["idempotency-key"];
  if (!key) {
    return execute();
  }

  const requested = fingerprint(request);
  const kept = store.transferIdempotency.get(key);
  if (kept === undefined) {
    const reply = execute();
    store.transferIdempotency.set(key, { fingerprint: requested, reply });
    return reply;
  }

  if (kept.fingerprint !== requested) {
    return stripeError(
      400,
      "idempotency_error",
      `Keys for idempotent requests can only be used with the same parameters they were first used with. Try using a key other than '${key}' if you meant to execute a different request.`,
    );
  }

  return {
    ...kept.reply,
    headers: { ...kept.reply.headers, "idempotent-replayed": "true" },
  };
}

function formatAmount(amount: number, currency: string): string {
  const formatter = new Intl.NumberFormat("en", {
    style: "currency",
    currency: currency.toUpperCase(),
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** digits);
}

function exceedsSource(
  store: StripeStore,
  sourceTransaction: string | undefined,
  amount: number,
  currency: string,
): string | null {
  const charge = sourceTransaction
    ? store.charges.get(sourceTransaction)
    : undefined;
  if (!sourceTransaction || !charge) {
    return null;
  }
  const settled = store.balanceTransactions.get(charge.balance_transaction);
  const cap = settled ?? charge;
  if (cap.currency !== currency.toLowerCase()) {
    return `The currency of source_transaction's balance transaction (${cap.currency}) must be the same as the transfer currency (${currency.toLowerCase()})`;
  }
  const tied = [...store.transfers.values()].filter(
    (transfer) => transfer.source_transaction === sourceTransaction,
  );
  const earlier = tied.reduce(
    (sum, transfer) => sum + transfer.amount - transfer.amount_reversed,
    0,
  );
  if (earlier + amount <= cap.amount) {
    return null;
  }
  const refusal = `Transfers using this transaction as a source must not exceed the source amount of ${formatAmount(cap.amount, cap.currency)}.`;
  if (tied.length === 0) {
    return refusal;
  }
  const already =
    tied.length === 1
      ? "There is already a transfer"
      : `There are already ${tied.length} transfers`;
  return `${refusal} (${already} using this source, amounting to ${formatAmount(earlier, cap.currency)}.)`;
}

export interface TransferSeed {
  destination: string;
  amount: number;
  currency: string;
  metadata?: Record<string, string>;
}

function recordTransfer(
  store: StripeStore,
  account: AccountRecord,
  draft: {
    amount: number;
    currency: string;
    sourceTransaction: string | null;
    metadata: Record<string, string>;
  },
): TransferRecord {
  const currency = draft.currency.toLowerCase();
  const converted = account.currency !== currency;
  const { chargeId: paymentId } = recordCharge(store, {
    idPrefix: "py",
    amount: converted
      ? Math.round(draft.amount * account.fxRate)
      : draft.amount,
    currency: account.currency,
    paymentMethodType: null,
    transactionType: "payment",
    exchangeRate: converted ? account.fxRate : null,
  });

  const transfer: TransferRecord = {
    id: store.nextId("tr"),
    amount: draft.amount,
    currency,
    destination: account.id,
    destination_payment: paymentId,
    source_transaction: draft.sourceTransaction,
    metadata: draft.metadata,
    created: nowInSeconds(),
    amount_reversed: 0,
  };
  store.transfers.set(transfer.id, transfer);
  return transfer;
}

export function seedTransfer(
  store: StripeStore,
  seed: TransferSeed,
): string | null {
  const account = store.accounts.get(seed.destination);
  if (!account) {
    return null;
  }
  return recordTransfer(store, account, {
    amount: seed.amount,
    currency: seed.currency,
    sourceTransaction: null,
    metadata: seed.metadata ?? {},
  }).id;
}

/** Reverses part or all of a transfer, the way a dashboard reversal would. */
export function reverseTransfer(
  store: StripeStore,
  id: string,
  amount: number,
): boolean {
  const transfer = store.transfers.get(id);
  if (!transfer) {
    return false;
  }
  transfer.amount_reversed = Math.min(
    transfer.amount,
    transfer.amount_reversed + amount,
  );
  return true;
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

      return idempotently(store, request, () => {
        const refusal = exceedsSource(
          store,
          asString(request.input.source_transaction),
          amount,
          currency,
        );
        if (refusal) {
          return invalidRequest(refusal);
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

        const transfer = recordTransfer(store, account, {
          amount,
          currency,
          sourceTransaction: asString(request.input.source_transaction) ?? null,
          metadata: asStringRecord(request.input.metadata),
        });

        return ok(serializeTransfer(store, transfer, request));
      });
    },

    [STRIPE_ROUTES.listTransfers]: (request) => {
      const destination = asString(request.input.destination);
      const createdFrom = asNumber(asRecord(request.input.created).gte);

      const matching = [...store.transfers.values()]
        .filter(
          (transfer) =>
            (destination === undefined ||
              transfer.destination === destination) &&
            (createdFrom === undefined || transfer.created >= createdFrom),
        )
        .reverse()
        .map((transfer) => serializeTransfer(store, transfer, request));

      return ok(list(matching, "/v1/transfers"));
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
