import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";
import { routeWebhookEvent } from "@/lib/stripe-webhook-route";

export type StripeWebhookHandler = (event: Stripe.Event) => Promise<void>;

/**
 * Shared Stripe webhook entry point. Owns: signature verification, secret
 * lookup, structured logging, and handler dispatch with error mapping.
 *
 * Each route supplies its own `secretEnvVar` and a map of `event.type` →
 * handler. A verified event whose type has no handler is acknowledged with 200
 * (not rejected): Stripe retries any non-2xx for ~3 days, so a 400 here would
 * pile up as failed deliveries for events we simply don't act on. After
 * signature verification the event is already authenticated, so a 400 buys no
 * security; we only return non-2xx where a retry can succeed later
 * (bad/missing signature → 400, missing secret → 500, handler throws → 500).
 * Intentional no-ops can still be registered as `async () => {}` to document
 * that the type is known and deliberately ignored (and to skip the warn log).
 */
export async function handleStripeWebhook(
  req: Request,
  opts: {
    secretEnvVar: string;
    handlers: Record<string, StripeWebhookHandler>;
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

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch (err) {
    logger.error({ err }, "Stripe webhook signature verification failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const route = routeWebhookEvent(opts.handlers, event);
  if (route.kind === "unusable") {
    logger.warn(
      "Signed Stripe webhook body is not a usable event; acknowledging without processing",
    );
    return NextResponse.json({ received: true });
  }

  logger.info(
    { type: route.type, id: event.id, account: event.account },
    "Stripe webhook received",
  );

  if (route.kind === "unhandled") {
    logger.warn(
      { type: route.type, id: event.id, account: event.account },
      "No handler for event type; acknowledging without processing",
    );
    return NextResponse.json({ received: true });
  }
  const { handler } = route;

  try {
    await handler(event);
  } catch (err) {
    logger.error({ err, type: route.type }, "Webhook handler error");
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
