import type { FaultOptions, RecordedRequest } from "./fake-services";
import type { RouteKey } from "./routes";
import {
  type BalanceAmount,
  type ConnectAccountSeed,
  createCreditNote,
  finalizeDraft,
  type PaidInvoiceRefs,
  type PayInvoiceOptions,
  refundCharge,
  reverseTransfer,
  type StripeCustomerSeed,
  type StripeFake,
  type StripeInvoiceSeed,
  seedAccount,
  seedCustomer,
  seedInvoice,
  seedTransfer,
  serializeInvoice,
  setAccountVerified,
  setBalance,
  setBalancePending,
  settleInvoice,
  type TransferSeed,
} from "./stripe";

/**
 * Everything a test can ask the fake to do, written once. The server exposes
 * this table under `POST /__control/<operation>` and `client.ts` is typed sugar
 * over it, so an operation is added in exactly one place.
 */

/** A control failure with the status the server should answer with. */
export class ControlError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ControlError";
  }
}

/** The traffic half of the control plane, which the server owns, not the fake. */
export interface TrafficControl {
  reset(): void;
  clearTraffic(): void;
  failNext(route: RouteKey, options: FaultOptions): void;
  hold(route: RouteKey): void;
  isHeld(route: RouteKey): boolean;
  release(route: RouteKey): void;
  requests(route?: RouteKey): RecordedRequest[];
}

type NoInput = Record<string, never>;

const OK = { ok: true } as const;

export function controlOperations(fake: StripeFake, traffic: TrafficControl) {
  return {
    /** Drops recorded traffic, armed faults and every Stripe record. */
    reset: (_input: NoInput) => {
      traffic.reset();
      return OK;
    },

    /** Drops recorded traffic and armed faults, keeping the Stripe records. */
    clearTraffic: (_input: NoInput) => {
      traffic.clearTraffic();
      return OK;
    },

    failNext: (input: { route: RouteKey } & FaultOptions) => {
      const { route, ...options } = input;
      traffic.failNext(route, options);
      return OK;
    },

    /** Holds the next request to `route` until `release`. */
    holdNext: (input: { route: RouteKey }) => {
      traffic.hold(input.route);
      return OK;
    },

    isHeld: (input: { route: RouteKey }) => ({
      held: traffic.isHeld(input.route),
    }),

    release: (input: { route: RouteKey }) => {
      traffic.release(input.route);
      return OK;
    },

    /** Forgets an idempotency key, as Stripe does once it expires. */
    expireIdempotencyKey: (input: { key: string }) => {
      fake.store.idempotency.delete(input.key);
      return OK;
    },

    requests: (input: { route?: RouteKey }) => ({
      requests: traffic.requests(input.route),
    }),

    seedCustomer: (input: StripeCustomerSeed) => ({
      id: seedCustomer(fake.store, input),
    }),

    seedConnectAccount: (input: ConnectAccountSeed) => ({
      id: seedAccount(fake.store, input),
    }),

    seedInvoice: (input: StripeInvoiceSeed) => {
      if (!fake.store.customers.has(input.customer)) {
        throw new ControlError(404, `No such customer: ${input.customer}.`);
      }
      return { id: seedInvoice(fake.store, input) };
    },

    seedTransfer: (input: TransferSeed) => {
      const id = seedTransfer(fake.store, input);
      if (id === null) {
        throw new ControlError(404, `No such account: ${input.destination}.`);
      }
      return { id };
    },

    reverseTransfer: (input: { id: string; amount: number }) => {
      if (!reverseTransfer(fake.store, input.id, input.amount)) {
        throw new ControlError(404, `No such transfer: ${input.id}.`);
      }
      return OK;
    },

    refundCharge: (input: { id: string; amount: number }) => {
      const error = refundCharge(fake.store, input.id, input.amount);
      if (error !== null) {
        throw new ControlError(400, error);
      }
      return OK;
    },

    createCreditNote: (input: { invoice: string; amount: number }) => {
      const created = createCreditNote(fake.store, input.invoice, input.amount);
      if ("error" in created) {
        throw new ControlError(400, created.error);
      }
      return created;
    },

    setAccountVerified: (input: { id: string; verified: boolean }) => {
      if (!setAccountVerified(fake.store, input.id, input.verified)) {
        throw new ControlError(404, `No such account: ${input.id}.`);
      }
      return OK;
    },

    /**
     * Pays an invoice out of band of the app, finalizing a draft first so a
     * spec can settle an invoice in one call.
     */
    payInvoice: (input: {
      invoice: string;
      options?: PayInvoiceOptions;
    }): PaidInvoiceRefs => {
      const invoice = fake.store.invoices.get(input.invoice);
      if (invoice === undefined) {
        throw new ControlError(404, `No such invoice: ${input.invoice}.`);
      }

      if (invoice.status === "draft") {
        finalizeDraft(invoice);
      }

      return settleInvoice(fake.store, invoice, input.options ?? {});
    },

    setBalance: (input: { available: BalanceAmount[] }) => {
      setBalance(fake.store, input.available);
      return OK;
    },

    setBalancePending: (input: { pending: BalanceAmount[] }) => {
      setBalancePending(fake.store, input.pending);
      return OK;
    },

    getInvoice: (input: { id: string }) => {
      const invoice = fake.store.invoices.get(input.id);
      if (invoice === undefined) {
        throw new ControlError(404, `No such invoice: ${input.id}.`);
      }
      return serializeInvoice(fake.store, invoice);
    },
  };
}

export type ControlOperations = ReturnType<typeof controlOperations>;

export type ControlName = keyof ControlOperations;

export type ControlInput<Name extends ControlName> = Parameters<
  ControlOperations[Name]
>[0];

export type ControlResult<Name extends ControlName> = ReturnType<
  ControlOperations[Name]
>;
