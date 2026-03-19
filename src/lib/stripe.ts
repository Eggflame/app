import Stripe from "stripe";

const stripe = new Stripe(`${process.env.STRIPE_API_KEY}`, {
  apiVersion: "2026-02-25.clover",
  ...(process.env.STRIPE_MOCK_URL && {
    host: new URL(process.env.STRIPE_MOCK_URL).hostname,
    port: Number(new URL(process.env.STRIPE_MOCK_URL).port),
    protocol: "http",
  }),
});

export { stripe };
