import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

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
 * allowlist enforcement (any type not in `handlers` returns 400), structured
 * logging, and handler dispatch with error mapping.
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

  logger.info(
    { type: notification.type, id: notification.id },
    "Stripe v2 webhook received",
  );

  const handler = opts.handlers[notification.type];
  if (!handler) {
    logger.warn(
      { type: notification.type, id: notification.id },
      "Rejecting event type not allowed on this endpoint",
    );
    return NextResponse.json(
      { error: "Event type not allowed on this endpoint" },
      { status: 400 },
    );
  }

  try {
    await handler(notification);
  } catch (err) {
    logger.error({ err, type: notification.type }, "V2 webhook handler error");
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
