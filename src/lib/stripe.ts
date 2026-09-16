import Stripe from "stripe";
import { STRIPE_API_VERSION } from "@/config/stripe-api-version";

/**
 * Optional redirect of the SDK to another origin, used by the e2e sandbox to
 * point it at a fake Stripe server. When `STRIPE_API_BASE_URL` is unset no
 * overrides are applied and the SDK uses its own defaults.
 *
 * The production guard keys on the secret, not NODE_ENV: the e2e sandbox runs
 * a real `next build` + `next start` (both force NODE_ENV=production) with the
 * override set, so NODE_ENV cannot distinguish the sandbox from a live
 * deployment - the live key can.
 */
export function stripeBaseUrlOverrides(
  env: Record<string, string | undefined> = process.env,
) {
  const baseUrl = env.STRIPE_API_BASE_URL;

  if (!baseUrl) {
    return {};
  }

  if (env.STRIPE_API_KEY?.startsWith("sk_live_")) {
    throw new Error(
      "STRIPE_API_BASE_URL must not be set with a live Stripe key.",
    );
  }

  if (!URL.canParse(baseUrl)) {
    throw new Error(
      `STRIPE_API_BASE_URL is not a valid URL, got "${baseUrl}".`,
    );
  }

  const url = new URL(baseUrl);
  const protocol = url.protocol.slice(0, -1);
  if (protocol !== "http" && protocol !== "https") {
    throw new Error(
      `STRIPE_API_BASE_URL must be an http or https URL, got "${baseUrl}".`,
    );
  }

  return {
    host: url.hostname,
    port: Number(url.port) || (protocol === "https" ? 443 : 80),
    protocol: protocol as "http" | "https",
  };
}

const globalForStripe = globalThis as unknown as {
  stripe: Stripe | undefined;
};

globalForStripe.stripe ??= new Stripe(`${process.env.STRIPE_API_KEY}`, {
  apiVersion: STRIPE_API_VERSION,
  ...stripeBaseUrlOverrides(),
});

export const stripe = globalForStripe.stripe;

/** Stripe timestamps are Unix seconds; convert to a Date, or null when absent. */
export function stripeEpochToDate(
  seconds: number | null | undefined,
): Date | null {
  return typeof seconds === "number" ? new Date(seconds * 1000) : null;
}

/** Sums a finalized invoice's total taxes. 0 when there are none, e.g. reverse charge. */
export function stripeInvoiceTaxCents(invoice: {
  total_taxes?: { amount: number }[] | null;
}): number {
  if (!invoice.total_taxes) return 0;
  return invoice.total_taxes.reduce((sum, tax) => sum + tax.amount, 0);
}
