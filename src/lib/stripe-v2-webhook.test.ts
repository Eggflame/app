import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { stripe } from "@/lib/stripe";
import { handleStripeV2Webhook } from "./stripe-v2-webhook";

const ENV_VAR = "STRIPE_TEST_V2_WEBHOOK_SECRET";

function makeRequest({
  body = "{}",
  signature,
}: {
  body?: string;
  signature?: string | null;
} = {}): Request {
  const headers = new Headers();
  if (signature !== null && signature !== undefined) {
    headers.set("stripe-signature", signature);
  }
  return new Request("https://example.com/webhook", {
    method: "POST",
    headers,
    body,
  });
}

function fakeNotification(
  overrides: { type?: string; relatedObjectId?: string } = {},
): Stripe.V2.Core.EventNotification {
  const relatedObjectId = overrides.relatedObjectId ?? "acct_1";
  return {
    id: "evtn_test",
    object: "v2.core.event",
    type: overrides.type ?? "v2.core.account.updated",
    created: "2026-06-23T00:00:00.000Z",
    livemode: false,
    related_object: {
      id: relatedObjectId,
      type: "account",
      url: `/v2/core/accounts/${relatedObjectId}`,
    },
  } as unknown as Stripe.V2.Core.EventNotification;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env[ENV_VAR] = "whsec_test";
});

describe("handleStripeV2Webhook", () => {
  it("returns 400 when stripe-signature header is missing", async () => {
    const res = await handleStripeV2Webhook(makeRequest({ signature: null }), {
      secretEnvVar: ENV_VAR,
      handlers: { "v2.core.account.updated": vi.fn() },
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "Missing signature" });
    expect(stripe.parseEventNotification).not.toHaveBeenCalled();
  });

  it("returns 500 when the configured secret env var is unset", async () => {
    delete process.env[ENV_VAR];
    const res = await handleStripeV2Webhook(makeRequest({ signature: "sig" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "v2.core.account.updated": vi.fn() },
    });
    expect(res.status).toBe(500);
    expect(stripe.parseEventNotification).not.toHaveBeenCalled();
  });

  it("returns 400 when signature verification throws", async () => {
    vi.mocked(stripe.parseEventNotification).mockImplementation(() => {
      throw new Error("bad signature");
    });
    const res = await handleStripeV2Webhook(makeRequest({ signature: "bad" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "v2.core.account.updated": vi.fn() },
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "Invalid signature" });
  });

  it("acknowledges (200) a verified type with no handler without processing it (avoids Stripe retries)", async () => {
    vi.mocked(stripe.parseEventNotification).mockReturnValue(
      fakeNotification({ type: "v2.core.event_destination.ping" }),
    );
    const handler = vi.fn();
    const res = await handleStripeV2Webhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "v2.core.account.updated": handler },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handler).not.toHaveBeenCalled();
  });

  it("dispatches to the matching handler on the happy path", async () => {
    const notification = fakeNotification({ type: "v2.core.account.updated" });
    vi.mocked(stripe.parseEventNotification).mockReturnValue(notification);
    const handler = vi.fn().mockResolvedValue(undefined);
    const res = await handleStripeV2Webhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "v2.core.account.updated": handler },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handler).toHaveBeenCalledWith(notification);
  });

  it("returns 500 when a handler throws (transient failure → Stripe retries)", async () => {
    vi.mocked(stripe.parseEventNotification).mockReturnValue(
      fakeNotification(),
    );
    const handler = vi.fn().mockRejectedValue(new Error("DB down"));
    const res = await handleStripeV2Webhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "v2.core.account.updated": handler },
    });
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      error: "Webhook handler failed",
    });
  });

  it("passes the full EventNotification (including related_object) to handlers", async () => {
    const notification = fakeNotification({
      type: "v2.core.account.updated",
      relatedObjectId: "acct_connected_1",
    });
    vi.mocked(stripe.parseEventNotification).mockReturnValue(notification);
    const handler = vi.fn().mockResolvedValue(undefined);
    await handleStripeV2Webhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "v2.core.account.updated": handler },
    });
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        related_object: expect.objectContaining({ id: "acct_connected_1" }),
      }),
    );
  });
});
