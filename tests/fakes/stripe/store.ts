import { randomUUID } from "node:crypto";
import { createCounter } from "../service";
import type { AccountRecord } from "./accounts";
import type { CustomerRecord, TaxIdRecord } from "./customers";
import type { EventRecord } from "./events";
import type {
  CreditNoteRecord,
  InvoiceItemRecord,
  InvoiceRecord,
} from "./invoices";
import type {
  BalanceAmount,
  BalanceTransactionRecord,
  ChargeRecord,
} from "./payments";
import type { TaxRateRecord } from "./tax-rates";
import type { IdempotentTransferOutcome, TransferRecord } from "./transfers";
import type {
  EventDestinationRecord,
  WebhookEndpointRecord,
} from "./webhook-endpoints";

/**
 * Everything the Stripe fake remembers. The resource modules are stateless
 * functions over this store, which is what lets each of them own one family of
 * records while transfers still read the destination account's currency from
 * the accounts module.
 */
export interface StripeStore {
  readonly customers: Map<string, CustomerRecord>;
  readonly taxIds: Map<string, TaxIdRecord>;
  readonly invoices: Map<string, InvoiceRecord>;
  readonly invoiceItems: Map<string, InvoiceItemRecord>;
  readonly creditNotes: Map<string, CreditNoteRecord>;
  readonly transfers: Map<string, TransferRecord>;
  readonly transferIdempotency: Map<string, IdempotentTransferOutcome>;
  readonly charges: Map<string, ChargeRecord>;
  readonly balanceTransactions: Map<string, BalanceTransactionRecord>;
  readonly accounts: Map<string, AccountRecord>;
  readonly taxRates: Map<string, TaxRateRecord>;
  readonly webhookEndpoints: Map<string, WebhookEndpointRecord>;
  readonly eventDestinations: Map<string, EventDestinationRecord>;
  readonly events: Map<string, EventRecord>;
  /** Platform balance, per currency, served by `GET /v1/balance`. */
  balanceAvailable: BalanceAmount[];
  /** Not-yet-settled balance, per currency, served by `GET /v1/balance`. */
  balancePending: BalanceAmount[];
  /**
   * Stripe object ids: a prefix, then a long alphanumeric body. The body pairs
   * a per-test counter with a random segment, because the counter restarts with
   * every reset while the sandbox database does not: ids that repeat would
   * collide with rows an earlier spec left behind.
   */
  nextId(prefix: string): string;
  /** Drops every record and restarts the id counters. */
  clear(): void;
}

// Comfortably above any amount a test releases, so a transfer only hits
// `balance_insufficient` when a test explicitly lowers it via `setBalance`.
const DEFAULT_BALANCE: BalanceAmount[] = [
  { amount: 100_000_000, currency: "eur" },
  { amount: 100_000_000, currency: "usd" },
];

export function createStore(): StripeStore {
  const records = {
    customers: new Map<string, CustomerRecord>(),
    taxIds: new Map<string, TaxIdRecord>(),
    invoices: new Map<string, InvoiceRecord>(),
    invoiceItems: new Map<string, InvoiceItemRecord>(),
    creditNotes: new Map<string, CreditNoteRecord>(),
    transfers: new Map<string, TransferRecord>(),
    transferIdempotency: new Map<string, IdempotentTransferOutcome>(),
    charges: new Map<string, ChargeRecord>(),
    balanceTransactions: new Map<string, BalanceTransactionRecord>(),
    accounts: new Map<string, AccountRecord>(),
    taxRates: new Map<string, TaxRateRecord>(),
    webhookEndpoints: new Map<string, WebhookEndpointRecord>(),
    eventDestinations: new Map<string, EventDestinationRecord>(),
    events: new Map<string, EventRecord>(),
  };

  let count = createCounter();

  return {
    ...records,
    balanceAvailable: [...DEFAULT_BALANCE],
    balancePending: [],
    nextId(prefix) {
      const unique = randomUUID().replace(/-/g, "").slice(0, 16);
      return `${prefix}_test${String(count(prefix)).padStart(4, "0")}${unique}`;
    },
    clear() {
      for (const map of Object.values(records)) {
        map.clear();
      }
      this.balanceAvailable = [...DEFAULT_BALANCE];
      this.balancePending = [];
      count = createCounter();
    },
  };
}
