import Stripe from "stripe";

const stripeSetup = () =>
  new Stripe(`${process.env.STRIPE_API_KEY}`, {
    apiVersion: "2026-02-25.clover",
    ...(process.env.STRIPE_MOCK_URL && {
      host: new URL(process.env.STRIPE_MOCK_URL).hostname,
      port: Number(new URL(process.env.STRIPE_MOCK_URL).port),
      protocol: "http",
    }),
  });

const globalForStripe = globalThis as unknown as {
  stripe: Stripe | undefined;
};

if (process.env.NODE_ENV !== "production") {
  globalForStripe.stripe ??= stripeSetup();
}

export const stripe =
  process.env.NODE_ENV === "production"
    ? stripeSetup()
    : (globalForStripe.stripe as Stripe);
