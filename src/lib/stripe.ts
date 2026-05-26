import Stripe from "stripe";
import { STRIPE_API_VERSION } from "@/config/stripe";

const globalForStripe = globalThis as unknown as {
  stripe: Stripe | undefined;
};

globalForStripe.stripe ??= new Stripe(`${process.env.STRIPE_API_KEY}`, {
  apiVersion: STRIPE_API_VERSION,
});

export const stripe = globalForStripe.stripe;
