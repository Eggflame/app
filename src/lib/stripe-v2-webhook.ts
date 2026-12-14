import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import { routeWebhookEvent } from "@/lib/stripe-webhook-route";

export type StripeV2WebhookHandler = (
  notification: Stripe.V2.Core.EventNotification,
) => Promise<void>;

/**
 * Shared entry point for Stripe **v2 event destinations** (thin events). The
 * v1 webhook path (`stripe-webhook.ts`) verifies with `constructEvent` and
 * dispatches on v1 `event.type`; v2 destinations sign with their own secret and
 * are verified with `parseEventNotification`, which yields an `EventNotification`
 * dispatched on its `type`.
 *
 * Mirrors `handleStripeWebhook`: signature verification, secret lookup,
 * structured logging, and handler dispatch with error mapping.
 *
 * A verified notification whose type has no handler is acknowledged with 200
 * (not rejected) — Stripe retries any non-2xx for ~3 days, and the
 * always-sent `v2.core.event_destination.ping` (plus any subscribed-but-
 * unhandled type) would otherwise pile up as failed deliveries. After
 * signature verification the event is already authenticated, so a 400 here
 * buys no security; we only return non-2xx where a retry can succeed later
 * (bad/missing signature → 400, missing secret → 500, handler throws → 500).
 */
export async function handleStripeV2Webhook(
  req: Request,
  opts: {
    secretEnvVar: string;
    handlers: Record<string, StripeV2WebhookHandler>;
  },
): Promise<Response> {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const secret = process.env[opts.secretEnvVar];
  if (!secret) {
    logger.error(`${opts.secretEnvVar} is not set`);
    return NextResponse.json(
      { error: "Server misconfigured" },
      { status: 500 },
    );
  }

  let notification: Stripe.V2.Core.EventNotification;
  try {
    notification = stripe.parseEventNotification(body, signature, secret);
  } catch (err) {
    logger.error({ err }, "Stripe v2 webhook signature verification failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const route = routeWebhookEvent(opts.handlers, notification);
  if (route.kind === "unusable") {
    logger.warn(
      "Signed Stripe v2 webhook body is not a usable event; acknowledging without processing",
    );
    return NextResponse.json({ received: true });
  }

  logger.info(
    { type: route.type, id: notification.id },
    "Stripe v2 webhook received",
  );

  if (route.kind === "unhandled") {
    logger.warn(
      { type: route.type, id: notification.id },
      "No handler for event type; acknowledging without processing",
    );
    return NextResponse.json({ received: true });
  }
  const { handler } = route;

  try {
    await handler(notification);
  } catch (err) {
    logger.error({ err, type: route.type }, "V2 webhook handler error");
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
