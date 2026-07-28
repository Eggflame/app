import { FAKE_SERVICES_URL } from "../setup/sandbox";
import type { FaultOptions, RecordedRequest } from "./fake-services";
import type { RouteKey } from "./routes";
import type {
  BalanceAmount,
  ConnectAccountSeed,
  PaidInvoiceRefs,
  PayInvoiceOptions,
  StripeCustomerSeed,
} from "./stripe";

/**
 * The per-test face of the fake. Playwright specs run in a different process
 * than the fake server, so this client speaks to the `/__control/*` endpoints
 * over HTTP; the method surface mirrors `FakeServices` one to one.
 */
export class FakeStripeClient {
  constructor(private readonly baseUrl: string = FAKE_SERVICES_URL) {}

  private async call<Result>(
    method: "GET" | "POST",
    action: string,
    body?: unknown,
  ): Promise<Result> {
    const response = await fetch(`${this.baseUrl}/__control/${action}`, {
      method,
      ...(body !== undefined
        ? {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });

    const payload = (await response.json()) as Result & { error?: string };
    if (!response.ok) {
      throw new Error(
        payload.error ?? `Control call ${action} failed (${response.status}).`,
      );
    }
    return payload;
  }

  async reset(): Promise<void> {
    await this.call("POST", "reset");
  }

  async failNext(route: RouteKey, options: FaultOptions = {}): Promise<void> {
    await this.call("POST", "fault", { route, ...options });
  }

  async failNth(
    route: RouteKey,
    nth: number,
    options: FaultOptions = {},
  ): Promise<void> {
    await this.call("POST", "fault", { route, nth, ...options });
  }

  async requests(route?: RouteKey): Promise<RecordedRequest[]> {
    const action =
      route === undefined
        ? "requests"
        : `requests?route=${encodeURIComponent(route)}`;
    const { requests } = await this.call<{ requests: RecordedRequest[] }>(
      "GET",
      action,
    );
    return requests;
  }

  async requestCount(route: RouteKey): Promise<number> {
    return (await this.requests(route)).length;
  }

  async lastRequest(route: RouteKey): Promise<RecordedRequest | undefined> {
    return (await this.requests(route)).at(-1);
  }

  async seedCustomer(seed: StripeCustomerSeed = {}): Promise<string> {
    const { id } = await this.call<{ id: string }>(
      "POST",
      "seed/customer",
      seed,
    );
    return id;
  }

  async seedConnectAccount(seed: ConnectAccountSeed = {}): Promise<string> {
    const { id } = await this.call<{ id: string }>(
      "POST",
      "seed/account",
      seed,
    );
    return id;
  }

  async setAccountVerified(id: string, verified = true): Promise<void> {
    await this.call("POST", "account-verified", { id, verified });
  }

  async payInvoice(
    invoice: string,
    options: PayInvoiceOptions = {},
  ): Promise<PaidInvoiceRefs> {
    return this.call<PaidInvoiceRefs>("POST", "pay-invoice", {
      invoice,
      options,
    });
  }

  async setBalance(available: BalanceAmount[]): Promise<void> {
    await this.call("POST", "balance", { available });
  }
}
