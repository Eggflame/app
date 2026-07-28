import type { FakeReply, FakeRequest, FakeService } from "../service";
import { bearerToken } from "../service";
import {
  accountRoutes,
  type ConnectAccountSeed,
  seedAccount,
  setAccountVerified,
} from "./accounts";
import {
  customerRoutes,
  type StripeCustomerSeed,
  seedCustomer,
} from "./customers";
import {
  invoiceRoutes,
  type PaidInvoiceRefs,
  type PayInvoiceOptions,
  payInvoice,
} from "./invoices";
import { type BalanceAmount, paymentRoutes } from "./payments";
import { stripeError } from "./shared";
import { createStore, type StripeStore } from "./store";
import { transferRoutes } from "./transfers";

export type { ConnectAccountSeed } from "./accounts";
export type { StripeCustomerSeed } from "./customers";
export type { PaidInvoiceRefs, PayInvoiceOptions } from "./invoices";
export type { BalanceAmount } from "./payments";

export class StripeFake implements FakeService {
  readonly name = "stripe";
  readonly prefixes = ["/v1", "/v2"] as const;
  readonly routes: FakeService["routes"];

  private readonly store: StripeStore;
  private readonly apiKey: string;

  constructor(apiKey = "sk_test_sandbox") {
    this.apiKey = apiKey;
    this.store = createStore();
    this.routes = {
      ...customerRoutes(this.store),
      ...invoiceRoutes(this.store),
      ...paymentRoutes(this.store),
      ...transferRoutes(this.store),
      ...accountRoutes(this.store),
    };
  }

  authenticate(request: FakeRequest): FakeReply | null {
    if (bearerToken(request) !== this.apiKey) {
      return stripeError(
        401,
        "invalid_request_error",
        "Invalid API Key provided.",
      );
    }
    return null;
  }

  errorEnvelope(status: number, message: string): FakeReply {
    return stripeError(
      status,
      status >= 500 ? "api_error" : "invalid_request_error",
      message,
    );
  }

  reset(): void {
    this.store.clear();
  }

  seedCustomer(seed: StripeCustomerSeed = {}): string {
    return seedCustomer(this.store, seed);
  }

  seedConnectAccount(seed: ConnectAccountSeed = {}): string {
    return seedAccount(this.store, seed);
  }

  setAccountVerified(id: string, verified: boolean): boolean {
    return setAccountVerified(this.store, id, verified);
  }

  payInvoice(
    invoiceId: string,
    options: PayInvoiceOptions = {},
  ): PaidInvoiceRefs | null {
    return payInvoice(this.store, invoiceId, options);
  }

  setBalance(available: BalanceAmount[]): void {
    this.store.balanceAvailable = available.map((entry) => ({
      amount: entry.amount,
      currency: entry.currency.toLowerCase(),
    }));
  }
}
