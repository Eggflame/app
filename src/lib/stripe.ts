import Stripe from "stripe";

const passthroughFetch = (...args: Parameters<typeof fetch>) => fetch(...args);

const stripeSetup = () =>
  new Stripe(`${process.env.STRIPE_API_KEY}`, {
    apiVersion: "2026-02-25.clover",
    httpClient:
      process.env.STRIPE_MOCK === "true"
        ? Stripe.createFetchHttpClient(passthroughFetch)
        : undefined,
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
