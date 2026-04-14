import { NextResponse } from "next/server";
import type Stripe from "stripe";
import {
  getCreatorByStripeAccountId,
  updateCreatorStripeVerified,
} from "@/features/creators/db";
import { getStripeAccountStatus } from "@/features/creators/stripe";
import { getInvoiceByStripeId } from "@/features/invoices/db";
import {
  getPayoutByTransferId,
  getPendingPayoutsByCampaignId,
  getUnlinkedPayoutByDestination,
  updatePayoutTransfer,
} from "@/features/payouts/db";
import { createStripeTransfer } from "@/features/payouts/stripe";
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

async function handleInvoicePaid(stripeInvoice: Stripe.Invoice) {
  const invoice = await getInvoiceByStripeId(stripeInvoice.id);
  if (!invoice) {
    logger.warn(
      { stripeInvoiceId: stripeInvoice.id },
      "Received invoice.paid for unknown invoice",
    );
    return;
  }

  logger.info(
    { invoiceId: invoice.id, campaignId: invoice.campaignId },
    "Invoice paid, checking for automatic payouts",
  );

  const payouts = await getPendingPayoutsByCampaignId(invoice.campaignId);

  if (payouts.length === 0) {
    logger.info(
      { campaignId: invoice.campaignId },
      "No pending payouts for this campaign",
    );
    return;
  }

  for (const payout of payouts) {
    const creator = payout.lineItem?.creator;
    if (!creator?.stripeAccountId) {
      logger.warn(
        { payoutId: payout.id },
        "Skipping payout: creator has no Stripe account",
      );
      continue;
    }

    // Only auto-release for creators with payoutMode "auto"
    if (creator.payoutMode !== "auto") {
      logger.info(
        { payoutId: payout.id, creatorId: creator.id },
        "Skipping payout: creator payoutMode is manual",
      );
      continue;
    }

    const creatorAmountCents = payout.lineItem?.amount ?? 0;
    if (creatorAmountCents <= 0) continue;

    // Verify creator's Stripe account before transferring
    try {
      const stripeStatus = await getStripeAccountStatus(
        creator.stripeAccountId,
      );
      if (!stripeStatus.isDetailsSubmitted || !stripeStatus.canReceivePayouts) {
        logger.warn(
          { payoutId: payout.id, creatorId: creator.id },
          "Skipping automatic payout: creator Stripe account not verified, flagging for admin review",
        );
        continue;
      }
    } catch {
      logger.error(
        { payoutId: payout.id, creatorId: creator.id },
        "Failed to verify creator Stripe account, skipping automatic payout",
      );
      continue;
    }

    const transfer = await createStripeTransfer({
      amountCents: creatorAmountCents,
      stripeAccountId: creator.stripeAccountId,
      campaignId: invoice.campaignId,
    });

    await updatePayoutTransfer(payout.id, transfer.id);

    logger.info(
      {
        payoutId: payout.id,
        transferId: transfer.id,
        campaignId: invoice.campaignId,
        creatorAmountCents,
      },
      "Automatic payout released to creator",
    );
  }
}

async function handleTransferUpdate(transfer: Stripe.Transfer) {
  const payout = await getPayoutByTransferId(transfer.id);

  if (!payout) {
    const campaignId = transfer.metadata?.campaignId;
    if (campaignId) {
      const destination =
        typeof transfer.destination === "string"
          ? transfer.destination
          : transfer.destination?.id;

      if (destination) {
        const unlinkedPayout = await getUnlinkedPayoutByDestination(
          campaignId,
          destination,
        );

        if (unlinkedPayout) {
          await updatePayoutTransfer(unlinkedPayout.id, transfer.id);
          logger.info(
            { payoutId: unlinkedPayout.id, transferId: transfer.id },
            "Linked transfer to payout via metadata",
          );
          return;
        }
      }
    }

    logger.warn(
      { transferId: transfer.id },
      "Received transfer event for unknown payout",
    );
    return;
  }

  logger.info(
    {
      payoutId: payout.id,
      transferId: transfer.id,
      amount: transfer.amount,
      currency: transfer.currency,
    },
    "Transfer updated",
  );
}

async function handleAccountUpdated(account: Stripe.Account) {
  const org = await getCreatorByStripeAccountId(account.id);

  if (!org) {
    logger.warn(
      { stripeAccountId: account.id },
      "Received account.updated for unknown organization",
    );
    return;
  }

  const status = await getStripeAccountStatus(account.id);
  const isVerified = status.isDetailsSubmitted && status.canReceivePayouts;

  await updateCreatorStripeVerified(org.id, isVerified);

  logger.info(
    {
      organizationId: org.id,
      stripeAccountId: account.id,
      stripeVerified: isVerified,
    },
    "Updated creator Stripe verification status",
  );
}
