import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { handleInvoicePaid } from "@/features/invoices/webhooks";
import { handleTransferUpdate } from "@/features/payouts/webhooks";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

/**
 * Platform-account Stripe webhook.
 *
 * Subscribed events (configure in Stripe dashboard for the platform account):
 *   - invoice.*           (currently invoice.paid)
 *   - transfer.*          (transfer.created, transfer.updated)
 *   - charge.*            (reserved for future use)
 *   - payment_intent.*    (reserved for future use)
 *
 * Connected-account events (account.updated, capability.updated, person.updated)
 * are handled by the separate Connect webhook at /api/stripe/webhook/connect.
 */
const PLATFORM_EVENT_ALLOWLIST = new Set<string>([
  "invoice.paid",
  "transfer.created",
  "transfer.updated",
]);

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const secret = process.env.STRIPE_PLATFORM_WEBHOOK_SECRET;
  if (!secret) {
    logger.error("STRIPE_PLATFORM_WEBHOOK_SECRET is not set");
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
      "Stripe platform webhook signature verification failed",
    );
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  logger.info(
    { type: event.type, id: event.id },
    "Stripe platform webhook received",
  );

  if (!PLATFORM_EVENT_ALLOWLIST.has(event.type)) {
    logger.warn(
      { type: event.type, id: event.id },
      "Rejecting event type not allowed on platform endpoint",
    );
    return NextResponse.json(
      { error: "Event type not allowed on this endpoint" },
      { status: 400 },
    );
  }

  try {
    switch (event.type) {
      case "invoice.paid":
        await handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;
      case "transfer.created":
      case "transfer.updated":
        await handleTransferUpdate(event.data.object as Stripe.Transfer);
        break;
      default:
        logger.info({ type: event.type }, "Unhandled webhook event type");
    }
  } catch (err) {
    logger.error({ err, type: event.type }, "Webhook handler error");
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
