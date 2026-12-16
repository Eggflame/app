import { expect } from "vitest";
import type { RecordedRequest } from "../../fakes";

export const GOLDEN_DIR = new URL("./goldens/", import.meta.url);

const STRIPE_ID = /\b([a-z]{2,8})_test[0-9a-z]+\b/g;
const INVOICE_NUMBER = /\bFAKE-test[0-9a-z]+\b/g;
const MONGO_ID = /\b[0-9a-f]{24}\b/g;
const SEED_SUFFIX = /\b[0-9a-z]{6,9}-\d+-[0-9a-z]{4}\b/g;
const RETRY_KEY = /\bstripe-node-retry-[0-9a-f-]{36}\b/g;
const KEY_ATTEMPT = /(?<=-)\d{13}(?=-)/g;
const ISO_TIME = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z\b/g;
const TIME_KEY = /(^|_)(date|at|created|expires)$/;

/**
 * Makes ids, keys and times of one output stable. The same id gets the same
 * placeholder everywhere in that output, numbered by first appearance, so a
 * golden still shows which request used the result of which.
 */
export class Stabilizer {
  private readonly seen = new Map<string, string>();

  private placeholder(kind: string, raw: string): string {
    const key = `${kind}:${raw}`;
    let value = this.seen.get(key);
    if (!value) {
      const count = [...this.seen.keys()].filter((k) =>
        k.startsWith(`${kind}:`),
      ).length;
      value = `<${kind}-${count + 1}>`;
      this.seen.set(key, value);
    }
    return value;
  }

  text(input: string): string {
    return input
      .replace(RETRY_KEY, "stripe-node-retry-<uuid>")
      .replace(STRIPE_ID, (raw, prefix: string) =>
        this.placeholder(prefix, raw),
      )
      .replace(INVOICE_NUMBER, "<invoice-number>")
      .replace(MONGO_ID, (raw) => this.placeholder("id", raw))
      .replace(SEED_SUFFIX, "<seed>")
      .replace(KEY_ATTEMPT, "<time>")
      .replace(ISO_TIME, "<time>");
  }

  value(input: unknown, key = ""): unknown {
    if (typeof input === "string") return this.text(input);
    if (typeof input === "number") {
      return TIME_KEY.test(key) && input > 1_000_000_000 ? "<time>" : input;
    }
    if (Array.isArray(input)) return input.map((item) => this.value(item, key));
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input as Record<string, unknown>).map(([k, v]) => [
          this.text(k),
          TIME_KEY.test(k) && /^\d{9,}$/.test(String(v))
            ? "<time>"
            : this.value(v, k),
        ]),
      );
    }
    return input;
  }
}

export function stableJson(value: unknown, stabilizer = new Stabilizer()) {
  return `${JSON.stringify(stabilizer.value(value), null, 2)}\n`;
}

/** What the fake Stripe received, in order, without its times and fault flags. */
export function stripeRequestLog(
  requests: RecordedRequest[],
  stabilizer = new Stabilizer(),
): unknown[] {
  return requests.map((request) =>
    stabilizer.value({
      request: request.route,
      path: request.path,
      stripeAccount: request.stripeAccount,
      idempotencyKey: request.idempotencyKey,
      params: request.json ?? request.input,
      status: request.status,
    }),
  ) as unknown[];
}

export async function expectGolden(name: string, content: string) {
  await expect(content).toMatchFileSnapshot(new URL(name, GOLDEN_DIR).pathname);
}
