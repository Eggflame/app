import Stripe from "stripe";
import { STRIPE_API_VERSION } from "@/config/stripe";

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
interface StripeBaseUrlOverrides {
  host?: string;
  port?: number;
  protocol?: "http" | "https";
}

function baseUrlOverrides(): StripeBaseUrlOverrides {
  const baseUrl = process.env.STRIPE_API_BASE_URL;

  if (!baseUrl) {
    return {};
  }

  if (process.env.STRIPE_API_KEY?.startsWith("sk_live_")) {
    throw new Error(
      "STRIPE_API_BASE_URL must not be set with a live Stripe key.",
    );
  }

  const url = new URL(baseUrl);
  const protocol =
    url.protocol === "http:"
      ? ("http" as const)
      : url.protocol === "https:"
        ? ("https" as const)
        : null;

  if (!protocol) {
    throw new Error(
      `STRIPE_API_BASE_URL must be an http or https URL, got "${baseUrl}".`,
    );
  }

  const defaultPort = protocol === "http" ? 80 : 443;

  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : defaultPort,
    protocol,
  };
}

const globalForStripe = globalThis as unknown as {
  stripe: Stripe | undefined;
};

globalForStripe.stripe ??= new Stripe(`${process.env.STRIPE_API_KEY}`, {
  apiVersion: STRIPE_API_VERSION,
  ...baseUrlOverrides(),
});

export const stripe = globalForStripe.stripe;

/** Stripe timestamps are Unix seconds; convert to a Date, or null when absent. */
export function stripeEpochToDate(
  seconds: number | null | undefined,
): Date | null {
  return typeof seconds === "number" ? new Date(seconds * 1000) : null;
}
