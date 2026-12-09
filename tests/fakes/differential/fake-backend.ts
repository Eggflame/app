import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { STRIPE_API_VERSION } from "@/config/stripe-api-version";
import { FakeStripeClient } from "../client";
import type { FakeServices } from "../fake-services";
import { CURRENCY, type StripeBackend } from "./scenarios";

const FAKE_RATE = 0.9;

/** The scenarios' Stripe when it is the fake: seeds go through its control plane. */
export function fakeBackend(services: FakeServices): StripeBackend {
  const stripe = new Stripe("sk_test_sandbox", {
    apiVersion: STRIPE_API_VERSION,
    host: "127.0.0.1",
    port: services.port,
    protocol: "http",
    maxNetworkRetries: 0,
  });
  const control = new FakeStripeClient(services.url);

  return {
    stripe,
    metadata: {},
    customer: () => control.seedCustomer(),
    transferableAccount: () => control.seedConnectAccount({ country: "NL" }),
    async paidCharge(amount) {
      const customer = await control.seedCustomer();
      const invoice = await control.seedInvoice({
        customer,
        amountCents: amount,
        currency: CURRENCY,
      });
      const { chargeId } = await control.payInvoice(invoice);
      return chargeId;
    },
    async convertedCharge(amount) {
      const customer = await control.seedCustomer();
      const invoice = await control.seedInvoice({
        customer,
        amountCents: amount,
        currency: "gbp",
      });
      const { chargeId } = await control.payInvoice(invoice, {
        settledAmountCents: Math.round(amount * FAKE_RATE),
        settledCurrency: CURRENCY,
        exchangeRate: FAKE_RATE,
      });
      return chargeId;
    },
    reverseTransfer: (transfer, amount) =>
      control.reverseTransfer(transfer, amount),
    async topUp() {},
    trackInvoice() {},
    key: (label) => `differential-${label}-${randomBytes(6).toString("hex")}`,
  };
}
