import Stripe from "stripe";

const globalForStripe = globalThis as unknown as {
  stripe: Stripe | undefined;
};

globalForStripe.stripe ??= new Stripe(`${process.env.STRIPE_API_KEY}`, {
  apiVersion: "2026-03-25.dahlia",
});

export const stripe = globalForStripe.stripe;
