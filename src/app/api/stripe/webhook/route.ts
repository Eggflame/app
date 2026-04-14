import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { handleAccountUpdated } from "@/features/creators/webhooks";
import { handleInvoicePaid } from "@/features/invoices/webhooks";
import { handleTransferUpdate } from "@/features/payouts/webhooks";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch (err) {
    logger.error({ err }, "Stripe webhook signature verification failed");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  logger.info({ type: event.type, id: event.id }, "Stripe webhook received");

  try {
    switch (event.type) {
      case "invoice.paid":
        await handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;
      case "transfer.created":
      case "transfer.updated":
        await handleTransferUpdate(event.data.object as Stripe.Transfer);
        break;
      case "account.updated":
        await handleAccountUpdated(event.data.object as Stripe.Account);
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
