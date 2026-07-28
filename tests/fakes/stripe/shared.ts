import { asStringArray } from "../encoding";
import type { FakeReply, FakeRequest } from "../service";
import { isRecord } from "../service";

/**
 * What every Stripe resource module needs from the others: the error and list
 * envelopes, and the lookup-or-404 guard that fronts almost every handler.
 */

export function nowInSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Errors carry Stripe's envelope so the SDK raises the real error classes, and
 * always `stripe-should-retry: false` so an injected failure is seen by the
 * caller instead of being swallowed by the SDK's automatic retries.
 */
export function stripeError(
  status: number,
  type: string,
  message: string,
  code?: string,
): FakeReply {
  return {
    status,
    body: {
      error: {
        type,
        message,
        ...(code ? { code } : {}),
      },
    },
    headers: { "stripe-should-retry": "false" },
  };
}

export function resourceMissing(message: string): FakeReply {
  return stripeError(404, "invalid_request_error", message, "resource_missing");
}

export function invalidRequest(message: string): FakeReply {
  return stripeError(400, "invalid_request_error", message);
}

/** A serialized resource, which is what a handler answers with when it works. */
export function ok(body: unknown): FakeReply {
  return { status: 200, body };
}

/** Stripe's list envelope. */
export function list(data: unknown[], url: string): Record<string, unknown> {
  return { object: "list", data, has_more: false, url };
}

export function expandsTo(request: FakeRequest, field: string): boolean {
  return asStringArray(request.input.expand).some((entry) =>
    entry.includes(field),
  );
}

/** Narrowing helpers for the JSON bodies the v2 surface sends. */
export function jsonRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function jsonString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function jsonStringRecord(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, nested] of Object.entries(jsonRecord(value))) {
    if (typeof nested === "string") {
      result[key] = nested;
    }
  }
  return result;
}

/**
 * Hands the record to `handle`, or answers with the `resource_missing` 404
 * Stripe raises for an unknown id.
 */
export function withRecord<Value>(
  records: Map<string, Value>,
  id: string,
  label: string,
  handle: (record: Value) => FakeReply,
): FakeReply {
  const record = records.get(id);

  return record === undefined
    ? resourceMissing(`No such ${label}: '${id}'`)
    : handle(record);
}
