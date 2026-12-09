import { type FakeServices, FakeStripeClient } from "../fakes";

/**
 * The fake Stripe of this test file. `services` reads the recorded traffic in
 * process; `client` is the control client the e2e seeds take.
 */
class FakeStripe {
  private current: FakeServices | undefined;

  use(services: FakeServices): void {
    this.current = services;
  }

  get services(): FakeServices {
    if (!this.current) throw new Error("The fake Stripe is not running");
    return this.current;
  }

  get client(): FakeStripeClient {
    return new FakeStripeClient(this.services.url);
  }
}

export const fake = new FakeStripe();
