import "dotenv/config";
import {
  CONNECT_WEBHOOK_EVENTS,
  PLATFORM_WEBHOOK_EVENTS,
} from "@/config/stripe-webhook-events";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import {
  findWebhookGaps,
  type WebhookSubscription,
} from "@/scripts/find-webhook-gaps";

/**
 * Compares the events the two webhook routes handle with what the Stripe
 * account of `STRIPE_API_KEY` sends: webhook endpoints and snapshot event
 * destinations for the platform route, thin event destinations for the
 * Connect route. Read only. Exits with code 1
 * when an event is missing, when a route has no enabled endpoint, or when a
 * destination does not listen to `@self`.
 *
 * Run with:
 *   pnpm script:check-webhook-events
 */

async function main() {
  const platform: WebhookSubscription[] = [];
  for await (const endpoint of stripe.webhookEndpoints.list({ limit: 100 })) {
    platform.push({
      url: endpoint.url,
      status: endpoint.status,
      enabledEvents: endpoint.enabled_events,
      eventsFrom: endpoint.application ? ["@accounts"] : ["@self"],
    });
  }

  const connect: WebhookSubscription[] = [];
  for await (const destination of stripe.v2.core.eventDestinations.list({
    include: ["webhook_endpoint.url"],
  })) {
    const url = destination.webhook_endpoint?.url;
    if (!url) continue;
    (destination.event_payload === "thin" ? connect : platform).push({
      url,
      status: destination.status,
      enabledEvents: destination.enabled_events,
      eventsFrom: destination.events_from ?? [],
    });
  }

  const reports = [
    ...findWebhookGaps(
      "/api/stripe/webhook",
      PLATFORM_WEBHOOK_EVENTS,
      platform,
    ).map((report) => ({ route: "platform", ...report })),
    ...findWebhookGaps(
      "/api/stripe/webhook/connect",
      CONNECT_WEBHOOK_EVENTS,
      connect,
    ).map((report) => ({ route: "connect", ...report })),
  ];

  for (const report of reports) {
    if (report.missing.length === 0) {
      logger.info(report, "Endpoint sends every handled event");
    } else {
      logger.warn(
        report,
        report.url
          ? "Endpoint misses handled events"
          : "No enabled endpoint for this route",
      );
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  logger.error({ error }, "Webhook event check failed");
  process.exitCode = 1;
});
