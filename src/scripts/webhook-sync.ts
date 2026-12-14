import { createHash } from "node:crypto";
import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";
import {
  assertStripeKeyMode,
  planWebhookSync,
  WEBHOOK_ROUTES,
  type WebhookPlan,
  type WebhookRouteName,
  type WebhookSubscription,
  type WebhookUpdate,
} from "@/scripts/webhook-plan";

/** The same endpoint and the same events give the same key, so a retry of one run is safe. */
function webhookSyncKey({
  id,
  enabledEvents,
}: Pick<WebhookUpdate, "id" | "enabledEvents">): string {
  const events = createHash("sha256")
    .update(enabledEvents.join(","))
    .digest("hex")
    .slice(0, 16);
  return stripeIdempotencyKey("webhook-sync", id, { step: events });
}

/**
 * Reads where the Stripe account sends events: v1 webhook endpoints and
 * snapshot event destinations feed the platform route, thin event
 * destinations feed the Connect route.
 */
export async function readWebhookPlan(): Promise<WebhookPlan> {
  const subscriptions: Record<WebhookRouteName, WebhookSubscription[]> = {
    platform: [],
    connect: [],
  };

  for await (const endpoint of stripe.webhookEndpoints.list({ limit: 100 })) {
    subscriptions.platform.push({
      id: endpoint.id,
      api: "v1",
      url: endpoint.url,
      status: endpoint.status,
      enabledEvents: endpoint.enabled_events,
      eventsFrom: endpoint.application ? ["@accounts"] : ["@self"],
    });
  }

  for await (const destination of stripe.v2.core.eventDestinations.list({
    include: ["webhook_endpoint.url"],
  })) {
    const url = destination.webhook_endpoint?.url;
    if (!url) continue;
    const route = destination.event_payload === "thin" ? "connect" : "platform";
    subscriptions[route].push({
      id: destination.id,
      api: "v2",
      url,
      status: destination.status,
      enabledEvents: destination.enabled_events,
      eventsFrom: destination.events_from ?? [],
    });
  }

  return planWebhookSync(
    WEBHOOK_ROUTES.map((route) => ({
      route,
      subscriptions: subscriptions[route.name],
    })),
  );
}

/**
 * Adds the events the webhook routes handle to every enabled endpoint that
 * lacks them, and changes nothing else: each update sends only the endpoint's
 * own events plus the missing ones. It fails before any write when a route
 * has no enabled endpoint or an endpoint listens to the wrong scope, and it
 * never creates or deletes an endpoint.
 */
export async function syncWebhookEvents(): Promise<WebhookPlan> {
  const plan = await readWebhookPlan();

  if (plan.problems.length > 0) {
    for (const problem of plan.problems) {
      logger.error(problem, "Webhook route needs a person");
    }
    const routes = [...new Set(plan.problems.map(({ route }) => route))];
    throw new Error(
      `The webhook sync changed nothing. Fix the ${routes.join(" and ")} route in the Stripe dashboard first.`,
    );
  }

  for (const update of plan.updates) {
    const idempotencyKey = webhookSyncKey(update);
    if (update.api === "v1") {
      await stripe.webhookEndpoints.update(
        update.id,
        {
          enabled_events:
            update.enabledEvents as Stripe.WebhookEndpointUpdateParams.EnabledEvent[],
        },
        { idempotencyKey },
      );
    } else {
      await stripe.v2.core.eventDestinations.update(
        update.id,
        { enabled_events: update.enabledEvents },
        { idempotencyKey },
      );
    }
    logger.info(
      { route: update.route, url: update.url, added: update.added },
      "Webhook endpoint now sends the added events",
    );
  }

  if (plan.updates.length === 0) {
    logger.info("Every webhook endpoint sends every handled event");
  }
  return plan;
}

/** The release job's `sync-webhooks` phase. */
export async function syncWebhooksPhase(
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  assertStripeKeyMode(env.STRIPE_API_KEY, env.STRIPE_KEY_MODE);
  await syncWebhookEvents();
}
