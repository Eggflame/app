import { FAKE_SERVICES_URL } from "../setup/sandbox";
import type { ControlInput, ControlName, ControlResult } from "./control";
import type { FaultOptions, RecordedRequest } from "./fake-services";
import type { RouteKey } from "./routes";
import type {
  BalanceAmount,
  ConnectAccountSeed,
  PaidInvoiceRefs,
  PayInvoiceOptions,
  StripeCustomerSeed,
  StripeInvoiceSeed,
  TransferSeed,
} from "./stripe";

/**
 * The per-test face of the fake. Playwright specs run in a different process
 * than the fake server, so this client posts to the `/__control/*` endpoints;
 * every method is typed sugar over one call into the operations table in
 * `control.ts`.
 */
export class FakeStripeClient {
  constructor(private readonly baseUrl: string = FAKE_SERVICES_URL) {}

  private async request<Name extends ControlName>(
    operation: Name,
    input: ControlInput<Name>,
  ): Promise<{
    status: number;
    payload: ControlResult<Name> & { error?: string };
  }> {
    const response = await fetch(`${this.baseUrl}/__control/${operation}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });

    const payload = (await response.json()) as ControlResult<Name> & {
      error?: string;
    };
    return { status: response.status, payload };
  }

  private async call<Name extends ControlName>(
    operation: Name,
    input: ControlInput<Name>,
  ): Promise<ControlResult<Name>> {
    const { status, payload } = await this.request(operation, input);
    if (status < 200 || status >= 300) {
      throw new Error(
        payload.error ?? `Control call ${operation} failed (${status}).`,
      );
    }
    return payload;
  }

  /** Drops recorded traffic, armed faults and every Stripe record. */
  async reset(): Promise<void> {
    await this.call("reset", {});
  }

  /** Drops recorded traffic and armed faults, keeping the Stripe records. */
  async clearTraffic(): Promise<void> {
    await this.call("clearTraffic", {});
  }

  async failNext(route: RouteKey, options: FaultOptions = {}): Promise<void> {
    await this.call("failNext", { route, ...options });
  }

  /** Holds the next request to `route` until `release(route)`. */
  async holdNext(route: RouteKey): Promise<void> {
    await this.call("holdNext", { route });
  }

  async isHeld(route: RouteKey): Promise<boolean> {
    const { held } = await this.call("isHeld", { route });
    return held;
  }

  async release(route: RouteKey): Promise<void> {
    await this.call("release", { route });
  }

  async expireIdempotencyKey(key: string): Promise<void> {
    await this.call("expireIdempotencyKey", { key });
  }

  async requests(route?: RouteKey): Promise<RecordedRequest[]> {
    const { requests } = await this.call("requests", { route });
    return requests;
  }

  async requestCount(route: RouteKey): Promise<number> {
    return (await this.requests(route)).length;
  }

  async lastRequest(route: RouteKey): Promise<RecordedRequest | undefined> {
    return (await this.requests(route)).at(-1);
  }

  async seedCustomer(seed: StripeCustomerSeed = {}): Promise<string> {
    const { id } = await this.call("seedCustomer", seed);
    return id;
  }

  async seedConnectAccount(seed: ConnectAccountSeed = {}): Promise<string> {
    const { id } = await this.call("seedConnectAccount", seed);
    return id;
  }

  async seedInvoice(seed: StripeInvoiceSeed): Promise<string> {
    const { id } = await this.call("seedInvoice", seed);
    return id;
  }

  async seedTransfer(seed: TransferSeed): Promise<string> {
    const { id } = await this.call("seedTransfer", seed);
    return id;
  }

  async reverseTransfer(id: string, amount: number): Promise<void> {
    await this.call("reverseTransfer", { id, amount });
  }

  async refundCharge(id: string, amount: number): Promise<void> {
    await this.call("refundCharge", { id, amount });
  }

  async createCreditNote(invoice: string, amount: number): Promise<string> {
    const { id } = await this.call("createCreditNote", { invoice, amount });
    return id;
  }

  async setAccountVerified(id: string, verified = true): Promise<void> {
    await this.call("setAccountVerified", { id, verified });
  }

  async payInvoice(
    invoice: string,
    options: PayInvoiceOptions = {},
  ): Promise<PaidInvoiceRefs> {
    return this.call("payInvoice", { invoice, options });
  }

  async setBalance(available: BalanceAmount[]): Promise<void> {
    await this.call("setBalance", { available });
  }

  async setBalancePending(pending: BalanceAmount[]): Promise<void> {
    await this.call("setBalancePending", { pending });
  }

  /** Null on a 404, so a spec can assert a draft is gone without catching. */
  async getInvoice(id: string): Promise<Record<string, unknown> | null> {
    const { status, payload } = await this.request("getInvoice", { id });
    if (status === 404) {
      return null;
    }
    if (status < 200 || status >= 300) {
      throw new Error(
        payload.error ?? `Control call getInvoice failed (${status}).`,
      );
    }
    return payload;
  }
}
