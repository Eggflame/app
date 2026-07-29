import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

import { stripe } from "@/lib/stripe";
import { handleStripeWebhook } from "./stripe-webhook";

const ENV_VAR = "STRIPE_TEST_WEBHOOK_SECRET";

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

function fakeEvent(
  overrides: { type?: string; account?: string } = {},
): Stripe.Event {
  return {
    id: "evt_test",
    type: overrides.type ?? "invoice.paid",
    data: { object: { id: "in_1" } },
    account: overrides.account,
  } as unknown as Stripe.Event;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env[ENV_VAR] = "whsec_test";
});

describe("handleStripeWebhook", () => {
  it("returns 400 when stripe-signature header is missing", async () => {
    const res = await handleStripeWebhook(makeRequest({ signature: null }), {
      secretEnvVar: ENV_VAR,
      handlers: { "invoice.paid": vi.fn() },
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "Missing signature" });
    expect(stripe.webhooks.constructEvent).not.toHaveBeenCalled();
  });

  it("returns 500 when the configured secret env var is unset", async () => {
    delete process.env[ENV_VAR];
    const res = await handleStripeWebhook(makeRequest({ signature: "sig" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "invoice.paid": vi.fn() },
    });
    expect(res.status).toBe(500);
    expect(stripe.webhooks.constructEvent).not.toHaveBeenCalled();
  });

  it("returns 400 when signature verification throws", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockImplementation(() => {
      throw new Error("bad signature");
    });
    const res = await handleStripeWebhook(makeRequest({ signature: "bad" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "invoice.paid": vi.fn() },
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "Invalid signature" });
  });

  it("acknowledges (200) an event type with no handler without processing it (avoids Stripe retries)", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      fakeEvent({ type: "charge.succeeded" }),
    );
    const handler = vi.fn();
    const res = await handleStripeWebhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "invoice.paid": handler },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handler).not.toHaveBeenCalled();
  });

  it("dispatches to the matching handler on the happy path", async () => {
    const event = fakeEvent({ type: "invoice.paid" });
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(event);
    const handler = vi.fn().mockResolvedValue(undefined);
    const res = await handleStripeWebhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "invoice.paid": handler },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handler).toHaveBeenCalledWith(event);
  });

  it("returns 500 when a handler throws (transient failure → Stripe retries)", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(fakeEvent());
    const handler = vi.fn().mockRejectedValue(new Error("DB down"));
    const res = await handleStripeWebhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "invoice.paid": handler },
    });
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      error: "Webhook handler failed",
    });
  });

  it("treats a no-op handler as 'acknowledged but not actioned' (200, no 400)", async () => {
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(
      fakeEvent({ type: "capability.updated" }),
    );
    const res = await handleStripeWebhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "capability.updated": async () => {} },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
  });

  it("passes the full Stripe.Event (including event.account) to handlers", async () => {
    const event = fakeEvent({
      type: "account.updated",
      account: "acct_connected_1",
    });
    vi.mocked(stripe.webhooks.constructEvent).mockReturnValue(event);
    const handler = vi.fn().mockResolvedValue(undefined);
    await handleStripeWebhook(makeRequest({ signature: "ok" }), {
      secretEnvVar: ENV_VAR,
      handlers: { "account.updated": handler },
    });
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ account: "acct_connected_1" }),
    );
  });
});
