import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/stripe");

vi.mock("@/features/creators/webhooks", () => ({
  handleAccountUpdated: vi.fn(),
}));

vi.mock("@/lib/logger");

import { handleAccountUpdated } from "@/features/creators/webhooks";
import { stripe } from "@/lib/stripe";
import { POST } from "./route";

// The Stripe event destination should be subscribed to exactly these types;
// any other verified type is acknowledged (200) without processing so Stripe
// doesn't retry it. This list is the operational contract under test.
const ALLOWED_TYPES = [
  "v2.core.account.updated",
  "v2.core.account[configuration.merchant].capability_status_updated",
  "v2.core.account[configuration.recipient].capability_status_updated",
  "v2.core.account[requirements].updated",
  "v2.core.account[identity].updated",
  "v2.core.account[defaults].updated",
];

function makeRequest(): Request {
  return new Request("https://example.com/api/stripe/webhook/connect", {
    method: "POST",
    headers: new Headers({ "stripe-signature": "ok" }),
    body: "{}",
  });
}

function notificationOf(
  type: string,
  relatedObjectId: string | null = "acct_1",
): Stripe.V2.Core.EventNotification {
  return {
    id: "evtn_test",
    object: "v2.core.event",
    type,
    created: "2026-06-23T00:00:00.000Z",
    livemode: false,
    related_object:
      relatedObjectId === null
        ? undefined
        : {
            id: relatedObjectId,
            type: "account",
            url: `/v2/core/accounts/${relatedObjectId}`,
          },
  } as unknown as Stripe.V2.Core.EventNotification;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_connect_test";
});

describe("POST /api/stripe/webhook/connect", () => {
  it.each(ALLOWED_TYPES)(
    "routes %s to handleAccountUpdated with the related account id",
    async (type) => {
      vi.mocked(stripe.parseEventNotification).mockReturnValue(
        notificationOf(type, "acct_creator_42"),
      );

      const res = await POST(makeRequest());

      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ received: true });
      expect(handleAccountUpdated).toHaveBeenCalledTimes(1);
      expect(handleAccountUpdated).toHaveBeenCalledWith("acct_creator_42");
    },
  );

  it("acknowledges the always-sent ping (200) without resyncing", async () => {
    vi.mocked(stripe.parseEventNotification).mockReturnValue(
      notificationOf("v2.core.event_destination.ping", null),
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expect(handleAccountUpdated).not.toHaveBeenCalled();
  });

  it("acknowledges an unlisted event type (200) without resyncing", async () => {
    vi.mocked(stripe.parseEventNotification).mockReturnValue(
      notificationOf("v2.core.account.closed"),
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(handleAccountUpdated).not.toHaveBeenCalled();
  });

  it("returns 500 when an allowed event has no related_object id", async () => {
    vi.mocked(stripe.parseEventNotification).mockReturnValue(
      notificationOf("v2.core.account.updated", null),
    );

    const res = await POST(makeRequest());

    expect(res.status).toBe(500);
    expect(handleAccountUpdated).not.toHaveBeenCalled();
  });

  it("returns 500 when the related_object is a singleton without an id", async () => {
    vi.mocked(stripe.parseEventNotification).mockReturnValue({
      id: "evtn_test",
      object: "v2.core.event",
      type: "v2.core.account.updated",
      created: "2026-06-23T00:00:00.000Z",
      livemode: false,
      related_object: { type: "account", url: "/v2/core/accounts" },
    } as unknown as Stripe.V2.Core.EventNotification);

    const res = await POST(makeRequest());

    expect(res.status).toBe(500);
    expect(handleAccountUpdated).not.toHaveBeenCalled();
  });
});
