import type Stripe from "stripe";
import { vi } from "vitest";

export { stripeEpochToDate, stripeInvoiceTaxCents } from "../stripe-values";

const mocks = new Map<string, ReturnType<typeof vi.fn>>();

export function calledStripeMethods(): string[] {
  return [...mocks]
    .filter(([, fn]) => fn.mock.calls.length > 0)
    .map(([path]) => path);
}

function node(path: string): unknown {
  const fn = vi.fn();
  mocks.set(path, fn);
  const children: Record<string, unknown> = {};
  return new Proxy(fn, {
    get(target, key, receiver) {
      if (typeof key !== "string" || key in target) {
        return Reflect.get(target, key, receiver);
      }
      if (!(key in children)) {
        children[key] = node(path ? `${path}.${key}` : key);
      }
      return children[key];
    },
  });
}

export const stripe = node("") as Stripe;
