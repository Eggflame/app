import { stripe } from "@/lib/stripe";

export const createEmptyStripeAccount = async () => {
  return stripe.accounts.create({ type: "standard" });
};
