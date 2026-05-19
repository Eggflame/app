import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { handleAccountUpdated } from "@/features/creators/webhooks";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

/**
 * Connect Stripe webhook.
 *
 * Subscribed events (configure in Stripe dashboard as a Connect endpoint):
 *   - account.updated
 *   - capability.updated
 *   - person.updated
 *
 * Connected-account `invoice.*` events will land here in a later slice.
 *
 * Uses its own signing secret (`STRIPE_CONNECT_WEBHOOK_SECRET`), distinct from
 * the platform-account webhook at /api/stripe/webhook.
 */
const CONNECT_EVENT_ALLOWLIST = new Set<string>([
  "account.updated",
  "capability.updated",
  "person.updated",
]);

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  if (!secret) {
    logger.error("STRIPE_CONNECT_WEBHOOK_SECRET is not set");
    return NextResponse.json(
      { error: "Server misconfigured" },
      { status: 500 },
    );
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch (err) {
    logger.error(
      { err },
      "Stripe Connect webhook signature verification failed",
    );
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  logger.info(
    { type: event.type, id: event.id, account: event.account },
    "Stripe Connect webhook received",
  );

  if (!CONNECT_EVENT_ALLOWLIST.has(event.type)) {
    logger.warn(
      { type: event.type, id: event.id },
      "Rejecting event type not allowed on Connect endpoint",
    );
    return NextResponse.json(
      { error: "Event type not allowed on this endpoint" },
      { status: 400 },
    );
  }

  try {
    switch (event.type) {
      case "account.updated":
        await handleAccountUpdated(event.data.object as Stripe.Account);
        break;
      case "capability.updated":
      case "person.updated":
        // Logged for visibility; no DB-side handler yet. We re-derive verification
        // status from `account.updated`, which Stripe also fires alongside these.
        logger.info(
          { type: event.type },
          "Connect event acknowledged (no handler)",
        );
        break;
      default:
        logger.info(
          { type: event.type },
          "Unhandled Connect webhook event type",
        );
    }
  } catch (err) {
    logger.error({ err, type: event.type }, "Connect webhook handler error");
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
