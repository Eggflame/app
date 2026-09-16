import type Stripe from "stripe";
import { vi } from "vitest";

const actual =
  await vi.importActual<typeof import("@/lib/stripe")>("@/lib/stripe");

export const stripeEpochToDate = actual.stripeEpochToDate;
export const stripeInvoiceTaxCents = actual.stripeInvoiceTaxCents;

function node(): unknown {
  const fn = vi.fn();
  const children: Record<string, unknown> = {};
  return new Proxy(fn, {
    get(target, key, receiver) {
      if (typeof key !== "string" || key in target) {
        return Reflect.get(target, key, receiver);
      }
      if (!(key in children)) {
        children[key] = node();
      }
      return children[key];
    },
  });
}

export const stripe = node() as Stripe;
