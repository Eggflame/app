import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { POST as connectPost } from "@/app/api/stripe/webhook/connect/route";
import {
  CONNECT_WEBHOOK_EVENTS,
  PLATFORM_WEBHOOK_EVENTS,
} from "@/config/stripe-webhook-events";
import { syncWebhookEvents, syncWebhooksPhase } from "@/scripts/webhook-sync";
import { STRIPE_ROUTES } from "../../fakes";
import { seedEventDestination, seedWebhookEndpoint } from "../../fakes/stripe";
import {
  CONNECT_WEBHOOK_SECRET,
  connectAccountNotification,
  signStripePayload,
} from "../../helpers/webhooks";
import { deliverWebhook } from "../payouts/scenario";
import { fake } from "../stripe";

const APP = "https://app.example.com";
const PLATFORM_URL = `${APP}/api/stripe/webhook`;
const CONNECT_URL = `${APP}/api/stripe/webhook/connect`;
const UNHANDLED_EVENT = "charge.succeeded";

const WRITES: string[] = [
  STRIPE_ROUTES.updateWebhookEndpoint,
  STRIPE_ROUTES.updateEventDestination,
];

const eventsHash = (events: string[]) =>
  createHash("sha256").update(events.join(",")).digest("hex").slice(0, 16);

const store = () => fake.services.stripe.store;
const writes = () =>
  fake.services.requests().filter(({ route }) => WRITES.includes(route));

/** An account whose endpoints each send some handled events and one the app ignores. */
function seedAccount() {
  seedWebhookEndpoint(store(), {
    url: PLATFORM_URL,
    enabled_events: [UNHANDLED_EVENT, PLATFORM_WEBHOOK_EVENTS[0]],
  });
  seedEventDestination(store(), {
    url: CONNECT_URL,
    enabled_events: [
      "v2.core.event_destination.ping",
      CONNECT_WEBHOOK_EVENTS[0],
    ],
  });
  seedWebhookEndpoint(store(), {
    url: "https://other.example.com/hooks",
    enabled_events: [UNHANDLED_EVENT],
  });
  seedWebhookEndpoint(store(), {
    url: PLATFORM_URL,
    status: "disabled",
    enabled_events: [],
  });
}

const endpoints = () =>
  structuredClone([
    ...store().webhookEndpoints.values(),
    ...store().eventDestinations.values(),
  ]).map(({ id, url, secret, status, enabled_events }) => ({
    id,
    url,
    secret,
    status,
    enabled_events,
  }));

describe("the webhook sync", () => {
  it("adds every handled event to each enabled endpoint on a route", async () => {
    seedAccount();

    await syncWebhookEvents();

    const [platform, other, disabled] = store().webhookEndpoints.values();
    const [connect] = store().eventDestinations.values();
    expect(platform.enabled_events).toEqual(
      expect.arrayContaining([...PLATFORM_WEBHOOK_EVENTS]),
    );
    expect(connect.enabled_events).toEqual(
      expect.arrayContaining([...CONNECT_WEBHOOK_EVENTS]),
    );
    expect(other.enabled_events).toEqual([UNHANDLED_EVENT]);
    expect(disabled.enabled_events).toEqual([]);
    expect(writes().map(({ idempotencyKey }) => idempotencyKey)).toEqual([
      `webhook-sync-${platform.id}-${eventsHash(platform.enabled_events)}`,
      `webhook-sync-${connect.id}-${eventsHash(connect.enabled_events)}`,
    ]);
  });

  it("The sync never removes an event from an endpoint.", async () => {
    seedAccount();
    const before = endpoints();

    await syncWebhookEvents();

    const after = new Map(
      endpoints().map((endpoint) => [endpoint.id, endpoint]),
    );
    for (const endpoint of before) {
      expect(after.get(endpoint.id)?.enabled_events).toEqual(
        expect.arrayContaining(endpoint.enabled_events),
      );
    }
  });

  it("The sync never creates or deletes an endpoint, and never changes its URL, signing secret or status.", async () => {
    seedAccount();
    const before = endpoints();

    await syncWebhookEvents();

    expect(endpoints().map(({ enabled_events: _, ...rest }) => rest)).toEqual(
      before.map(({ enabled_events: _, ...rest }) => rest),
    );
    const sent = writes().map(({ input, json }) =>
      Object.keys(json && typeof json === "object" ? json : input),
    );
    expect(sent).toEqual([["enabled_events"], ["enabled_events"]]);
  });

  it("A second run makes no Stripe write.", async () => {
    seedAccount();
    await syncWebhookEvents();
    fake.services.clearTraffic();

    await syncWebhookEvents();

    expect(writes()).toEqual([]);
  });

  it("When a route has no enabled endpoint, the sync fails and names the route. It never creates an endpoint.", async () => {
    seedWebhookEndpoint(store(), {
      url: PLATFORM_URL,
      enabled_events: [UNHANDLED_EVENT],
    });
    seedEventDestination(store(), { url: CONNECT_URL, status: "disabled" });
    const before = endpoints();

    await expect(syncWebhookEvents()).rejects.toThrow(/connect route/);

    expect(endpoints()).toEqual(before);
    expect(writes()).toEqual([]);
  });

  it.each([
    ["test", "rk_live_key"],
    ["test", "sk_live_key"],
    ["live", "sk_test_key"],
    ["live", "sk_live_key"],
  ])(
    "in mode %s refuses the key %s before it calls Stripe",
    async (mode, key) => {
      seedAccount();

      await expect(
        syncWebhooksPhase({ STRIPE_API_KEY: key, STRIPE_KEY_MODE: mode }),
      ).rejects.toThrow(/STRIPE_KEY_MODE/);

      expect(fake.services.requests()).toEqual([]);
    },
  );
});

describe("an event the sync adds before the deploy", () => {
  it("is acknowledged by the platform route of a revision that does not handle it", async () => {
    const { status } = await deliverWebhook(UNHANDLED_EVENT, {
      id: "ch_unhandled",
      object: "charge",
    });

    expect(status).toBe(200);
  });

  it("is acknowledged by the Connect route of a revision that does not handle it", async () => {
    const body = JSON.stringify({
      ...connectAccountNotification(
        "v2.core.account.updated",
        "acct_unhandled",
      ),
      type: "v2.core.event_destination.ping",
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signStripePayload(
      body,
      timestamp,
      CONNECT_WEBHOOK_SECRET,
    );

    const response = await connectPost(
      new Request(CONNECT_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": `t=${timestamp},v1=${signature}`,
        },
        body,
      }),
    );

    expect(response.status).toBe(200);
  });
});
