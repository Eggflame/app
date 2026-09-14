/**
 * Delivering Stripe webhooks to the app under test.
 *
 * The sandbox owns both webhook secrets (see `tests/setup/sandbox.ts`), so a
 * test signs a payload itself and posts it exactly the way Stripe would. No
 * tunnel, no real Stripe account, and Stripe's delivery semantics (duplicates,
 * replays, tampered payloads) become plain function calls.
 *
 * Two endpoints exist, with different envelopes but the same signature scheme
 * (`t=<ts>,v1=<hmac-sha256(ts.body)>`): the platform endpoint receives classic
 * v1 events (`stripeEvent`), the Connect endpoint receives v2 thin event
 * notifications (`connectAccountNotification`).
 */

import { createHmac, randomUUID } from "node:crypto";
import type { APIRequestContext, APIResponse } from "@playwright/test";
import { STRIPE_API_VERSION } from "../../src/config/stripe-api-version";
import { sandboxEnv } from "../setup/sandbox";

/** Platform endpoint (`src/app/api/stripe/webhook/route.ts`). */
export const PLATFORM_WEBHOOK_PATH = "/api/stripe/webhook";

/** Connect endpoint (`src/app/api/stripe/webhook/connect/route.ts`). */
export const CONNECT_WEBHOOK_PATH = "/api/stripe/webhook/connect";

export const PLATFORM_WEBHOOK_SECRET =
  sandboxEnv.STRIPE_PLATFORM_WEBHOOK_SECRET;

export const CONNECT_WEBHOOK_SECRET = sandboxEnv.STRIPE_CONNECT_WEBHOOK_SECRET;

/**
 * A classic Stripe event envelope. The app reads `type` and `data.object`; the
 * rest is present so the payload deserializes as a real event.
 */
export type StripeEventPayload = {
  id: string;
  object: "event";
  api_version: string;
  created: number;
  type: string;
  data: { object: Record<string, unknown> };
  livemode: boolean;
  pending_webhooks: number;
  request: { id: string | null; idempotency_key: string | null };
};

/** The six v2 account notification types the Connect handler dispatches on. */
export type ConnectEventType =
  | "v2.core.account.updated"
  | "v2.core.account[configuration.merchant].capability_status_updated"
  | "v2.core.account[configuration.recipient].capability_status_updated"
  | "v2.core.account[requirements].updated"
  | "v2.core.account[identity].updated"
  | "v2.core.account[defaults].updated";

/**
 * A v2 thin event notification. The app's handler reads `type` and
 * `related_object.id`; `object` must not be `"event"` or the SDK's
 * `parseEventNotification` rejects it as a v1 payload.
 */
export type ConnectNotificationPayload = {
  id: string;
  object: "v2.core.event";
  type: ConnectEventType;
  created: string;
  livemode: boolean;
  related_object: { id: string; type: "v2.core.account"; url: string };
};

export type DeliverWebhookOptions = {
  /**
   * Unix seconds signed into the header as `t=`. Defaults to now; move it
   * outside Stripe's five-minute tolerance to express a replayed delivery.
   */
  timestamp?: number;
  /** Replaces the computed `v1=` signature, for tampered-payload cases. */
  signature?: string;
  /**
   * Replaces the whole `stripe-signature` header. `null` omits the header
   * altogether, which is the "no signature" case.
   */
  header?: string | null;
  /** Secret to sign with. Defaults to the endpoint's sandbox secret. */
  secret?: string;
};

/**
 * The `v1` signature Stripe puts in `stripe-signature`: a hex HMAC-SHA256 of
 * `"<timestamp>.<rawBody>"` keyed with the endpoint's signing secret. Both v1
 * events and v2 thin notifications are signed this way.
 */
export function signStripePayload(
  payload: string,
  timestamp: number,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
}

async function deliver(
  request: APIRequestContext,
  path: string,
  defaultSecret: string,
  payload: unknown,
  options: DeliverWebhookOptions,
): Promise<APIResponse> {
  const body = JSON.stringify(payload);
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  const signature =
    options.signature ??
    signStripePayload(body, timestamp, options.secret ?? defaultSecret);
  const header =
    options.header === undefined
      ? `t=${timestamp},v1=${signature}`
      : options.header;

  return request.post(path, {
    headers: {
      "content-type": "application/json",
      ...(header === null ? {} : { "stripe-signature": header }),
    },
    data: body,
  });
}

/** Posts a v1 event to the platform endpoint with a valid signature. */
export async function deliverPlatformWebhook(
  request: APIRequestContext,
  event: StripeEventPayload,
  options: DeliverWebhookOptions = {},
): Promise<APIResponse> {
  return deliver(
    request,
    PLATFORM_WEBHOOK_PATH,
    PLATFORM_WEBHOOK_SECRET,
    event,
    options,
  );
}

/** Posts a v2 thin notification to the Connect endpoint with a valid signature. */
export async function deliverConnectWebhook(
  request: APIRequestContext,
  notification: ConnectNotificationPayload,
  options: DeliverWebhookOptions = {},
): Promise<APIResponse> {
  return deliver(
    request,
    CONNECT_WEBHOOK_PATH,
    CONNECT_WEBHOOK_SECRET,
    notification,
    options,
  );
}

/** Wraps an object in a v1 event envelope of the given type. */
export function stripeEvent(
  type: string,
  object: Record<string, unknown>,
): StripeEventPayload {
  return {
    id: `evt_test_${randomUUID().replace(/-/g, "")}`,
    object: "event",
    api_version: STRIPE_API_VERSION,
    created: Math.floor(Date.now() / 1000),
    type,
    data: { object },
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
  };
}

/**
 * A v2 account notification for `accountId`. The handler re-fetches the
 * account from the (fake) Stripe API, so the notification only names it.
 */
export function connectAccountNotification(
  type: ConnectEventType,
  accountId: string,
): ConnectNotificationPayload {
  return {
    id: `evt_test_${randomUUID().replace(/-/g, "")}`,
    object: "v2.core.event",
    type,
    created: new Date().toISOString(),
    livemode: false,
    related_object: {
      id: accountId,
      type: "v2.core.account",
      url: `/v2/core/accounts/${accountId}`,
    },
  };
}
