import {
  CONNECT_WEBHOOK_EVENTS,
  PLATFORM_WEBHOOK_EVENTS,
} from "@/config/stripe-webhook-events";

export type WebhookRouteName = "platform" | "connect";

export type WebhookRoute = {
  name: WebhookRouteName;
  path: string;
  events: readonly string[];
};

export const WEBHOOK_ROUTES: readonly WebhookRoute[] = [
  {
    name: "platform",
    path: "/api/stripe/webhook",
    events: PLATFORM_WEBHOOK_EVENTS,
  },
  {
    name: "connect",
    path: "/api/stripe/webhook/connect",
    events: CONNECT_WEBHOOK_EVENTS,
  },
];

/** A v1 webhook endpoint or a v2 event destination, as the Stripe account holds it. */
export type WebhookSubscription = {
  id: string;
  api: "v1" | "v2";
  url: string;
  status: string;
  enabledEvents: string[];
  eventsFrom: string[];
};

export type WebhookUpdate = {
  route: WebhookRouteName;
  id: string;
  api: "v1" | "v2";
  url: string;
  added: string[];
  enabledEvents: string[];
};

export type WebhookProblem = {
  route: WebhookRouteName;
  url: string | null;
  problem: string;
};

export type WebhookPlan = {
  updates: WebhookUpdate[];
  problems: WebhookProblem[];
};

/**
 * What the sync must change so every enabled endpoint on a route's path sends
 * every event the route handles. An update keeps every event the endpoint
 * already sends and only appends. A route without an enabled endpoint, or an
 * endpoint that does not listen to the account's own events, is a problem
 * that only a person can fix, never an update.
 */
export function planWebhookSync(
  routes: readonly {
    route: WebhookRoute;
    subscriptions: readonly WebhookSubscription[];
  }[],
): WebhookPlan {
  const plan: WebhookPlan = { updates: [], problems: [] };

  for (const { route, subscriptions } of routes) {
    const onPath = subscriptions.filter(
      ({ url, status }) =>
        status === "enabled" && new URL(url).pathname === route.path,
    );
    if (onPath.length === 0) {
      plan.problems.push({
        route: route.name,
        url: null,
        problem: `No enabled endpoint for ${route.path}. Create one in the Stripe dashboard.`,
      });
      continue;
    }

    for (const subscription of onPath) {
      if (!subscription.eventsFrom.includes("@self")) {
        plan.problems.push({
          route: route.name,
          url: subscription.url,
          problem:
            "The endpoint does not listen to the account's own events (@self). Fix it in the Stripe dashboard.",
        });
        continue;
      }
      const enabled = new Set(subscription.enabledEvents);
      if (enabled.has("*")) continue;
      const added = route.events.filter((event) => !enabled.has(event));
      if (added.length === 0) continue;
      plan.updates.push({
        route: route.name,
        id: subscription.id,
        api: subscription.api,
        url: subscription.url,
        added,
        enabledEvents: [...subscription.enabledEvents, ...added],
      });
    }
  }

  return plan;
}

export type StripeKeyMode = "live" | "test";

const KEY_PREFIXES: Record<StripeKeyMode, readonly string[]> = {
  live: ["rk_live_"],
  test: ["sk_test_", "rk_test_"],
};

/**
 * Refuses a Stripe key that does not match the mode the workflow declared: a
 * live job takes only a live restricted key, a test job only a test key.
 */
export function assertStripeKeyMode(
  key: string | undefined,
  mode: string | undefined,
): void {
  if (mode !== "live" && mode !== "test") {
    throw new Error(
      `STRIPE_KEY_MODE must be "live" or "test", got "${mode ?? ""}".`,
    );
  }
  if (!key) {
    throw new Error("STRIPE_API_KEY is not set.");
  }
  if (!KEY_PREFIXES[mode].some((prefix) => key.startsWith(prefix))) {
    throw new Error(
      `The Stripe key does not fit STRIPE_KEY_MODE=${mode}: it takes a key that starts with ${KEY_PREFIXES[mode].join(" or ")}.`,
    );
  }
}
