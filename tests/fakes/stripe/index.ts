import type { FakeReply, FakeRequest, RouteHandlers } from "../service";
import { bearerToken } from "../service";
import { accountRoutes } from "./accounts";
import { customerRoutes } from "./customers";
import { eventRoutes } from "./events";
import { invoiceRoutes } from "./invoices";
import { paymentRoutes } from "./payments";
import { stripeError } from "./shared";
import { createStore, type StripeStore } from "./store";
import { taxRateRoutes } from "./tax-rates";
import { transferRoutes } from "./transfers";
import { webhookEndpointRoutes } from "./webhook-endpoints";

export {
  ACCOUNT_SECTIONS,
  type ConnectAccountSeed,
  seedAccount,
  setAccountVerified,
} from "./accounts";
export { type StripeCustomerSeed, seedCustomer } from "./customers";
export { seedEvent } from "./events";
export {
  createCreditNote,
  finalizeDraft,
  type PaidInvoiceRefs,
  type PayInvoiceOptions,
  type StripeInvoiceSeed,
  seedInvoice,
  serializeInvoice,
  settleInvoice,
} from "./invoices";
export {
  type BalanceAmount,
  refundCharge,
  setBalance,
  setBalancePending,
} from "./payments";
export type { StripeStore } from "./store";
export { reverseTransfer, seedTransfer, type TransferSeed } from "./transfers";
export { seedEventDestination, seedWebhookEndpoint } from "./webhook-endpoints";

export const FAKE_STRIPE_API_VERSION = "2026-11-18.endive";

/**
 * The Stripe fake: its route table, its authentication rule, its error shape
 * and the store behind them. Seeding and the other state changes tests drive
 * are plain functions over `store`, called by the control plane in
 * `control.ts`, so this class forwards nothing.
 */
export class StripeFake {
  readonly routes: RouteHandlers;
  readonly store: StripeStore;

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
      ...taxRateRoutes(this.store),
      ...webhookEndpointRoutes(this.store),
      ...eventRoutes(this.store),
    };
  }

  /** The reply for an unauthenticated request, or null to let it through. */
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

  /**
   * The fake's error shape, so the server can answer for it without knowing
   * which client is going to parse the result.
   */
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
}
