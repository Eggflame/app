import { describe, expect, it } from "vitest";
import {
  assertStripeKeyMode,
  planWebhookSync,
  type WebhookRoute,
  type WebhookSubscription,
} from "@/scripts/webhook-plan";

const route: WebhookRoute = {
  name: "platform",
  path: "/api/stripe/webhook",
  events: ["invoice.paid", "transfer.reversed"],
};
const url = `https://app.example.com${route.path}`;

const endpoint = (
  enabledEvents: string[],
  rest: Partial<WebhookSubscription> = {},
): WebhookSubscription => ({
  id: "we_1",
  api: "v1",
  url,
  status: "enabled",
  enabledEvents,
  eventsFrom: ["@self"],
  ...rest,
});

const plan = (...subscriptions: WebhookSubscription[]) =>
  planWebhookSync([{ route, subscriptions }]);

describe("planWebhookSync", () => {
  it("appends the missing events to each enabled endpoint on the path", () => {
    expect(
      plan(
        endpoint(["charge.succeeded", "invoice.paid"]),
        endpoint(route.events as string[], { id: "we_2" }),
        endpoint([], { id: "we_3", url: `${url}/connect` }),
        endpoint([], { id: "we_4", status: "disabled" }),
      ),
    ).toEqual({
      updates: [
        {
          route: "platform",
          id: "we_1",
          api: "v1",
          url,
          added: ["transfer.reversed"],
          enabledEvents: [
            "charge.succeeded",
            "invoice.paid",
            "transfer.reversed",
          ],
        },
      ],
      problems: [],
    });
  });

  it("treats * as every event", () => {
    expect(plan(endpoint(["*"]))).toEqual({ updates: [], problems: [] });
  });

  it("names the route that has no enabled endpoint", () => {
    expect(plan(endpoint([], { status: "disabled" }))).toEqual({
      updates: [],
      problems: [
        {
          route: "platform",
          url: null,
          problem: expect.stringContaining(route.path),
        },
      ],
    });
  });

  it("reports an endpoint that does not listen to @self instead of updating it", () => {
    expect(plan(endpoint([], { eventsFrom: ["@accounts"] }))).toEqual({
      updates: [],
      problems: [
        { route: "platform", url, problem: expect.stringContaining("@self") },
      ],
    });
  });
});

describe("assertStripeKeyMode", () => {
  it.each([
    ["live", "rk_live_123"],
    ["test", "sk_test_123"],
    ["test", "rk_test_123"],
  ])("takes a %s key %s", (mode, key) => {
    expect(() => assertStripeKeyMode(key, mode)).not.toThrow();
  });

  it.each([
    ["live", "sk_test_123"],
    ["live", "rk_test_123"],
    ["live", "sk_live_123"],
    ["test", "sk_live_123"],
    ["test", "rk_live_123"],
    ["test", undefined],
  ])("refuses for mode %s the key %s", (mode, key) => {
    expect(() => assertStripeKeyMode(key, mode)).toThrow();
  });

  it.each([undefined, "", "production"])("refuses the mode %s", (mode) => {
    expect(() => assertStripeKeyMode("sk_test_123", mode)).toThrow(
      /STRIPE_KEY_MODE/,
    );
  });
});
