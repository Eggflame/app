import {
  flipCampaignStatus,
  getCampaignWithInvoicesAndPayouts,
} from "@/features/campaigns/db";
import { LOCKED_CAMPAIGN_MESSAGE } from "@/features/campaigns/lock";
import type { CampaignStatus } from "@/features/campaigns/status";
import { updateInvoiceStripeFields } from "@/features/invoices/db";
import {
  extractStripeInvoiceFields,
  voidStripeInvoice,
} from "@/features/invoices/stripe";
import { syncInvoiceFromStripe } from "@/features/invoices/sync";
import { deletePayoutsByCampaignId } from "@/features/payouts/db";
import {
  isPayoutReleased,
  storedTransferFacts,
} from "@/features/payouts/transfer-state";
import {
  linkUnrecordedTransfers,
  UNCONFIRMED_TRANSFER_MESSAGE,
} from "@/features/payouts/unrecorded-transfers";
import type { Invoice } from "@/generated/prisma/client";
import { logger } from "@/lib/logger";
import { stripeIdempotencyKey } from "@/lib/stripe-idempotency";

export type CancelResult =
  | { kind: "cancelled" }
  | { kind: "failed"; reason: string };

/**
 * Cancels an active campaign and unwinds its billing side effects: the
 * brand-side Stripe invoice is voided, and the seeded payout rows that never
 * reached Stripe are removed. A payout with a recorded transfer attempt stays.
 *
 * Draft campaigns are never cancelled; they are deleted outright
 * (`adminDeleteCampaignAction`), since they carry no invoice, no payouts, and
 * no audit trail. The state machine reflects this: `draft` cannot transition
 * to `cancelled`.
 *
 * Irreversible states are refused up front rather than half-handled: a paid
 * invoice needs a refund decision, and a released payout needs a Transfer
 * reversal. Both are out of scope for cancellation, so the function returns
 * `{ kind: "failed" }` and asks the admin to resolve the money movement first.
 *
 * Per the lifecycle, `completed` is the only status that releases payouts and
 * issues self-billed invoices, and `completed` campaigns cannot be cancelled —
 * so in practice the released-payout guard is defensive.
 */
export async function cancelCampaign(
  campaignId: string,
): Promise<CancelResult> {
  const campaign = await getCampaignWithInvoicesAndPayouts(campaignId);

  if (!campaign) return { kind: "failed", reason: "Campaign not found" };
  if (campaign.archivedAt) {
    return { kind: "failed", reason: LOCKED_CAMPAIGN_MESSAGE };
  }
  if (campaign.status !== "active") {
    return {
      kind: "failed",
      reason: `Campaign cannot be cancelled from status "${campaign.status}"`,
    };
  }

  const invoices: Invoice[] = [];
  for (const invoice of campaign.invoices) {
    try {
      invoices.push(
        (await syncInvoiceFromStripe(invoice.stripeInvoiceId)) ?? invoice,
      );
    } catch (error) {
      logger.error(
        { error, campaignId, invoiceId: invoice.id },
        "Failed to refresh invoice from Stripe before cancelling campaign",
      );
      return {
        kind: "failed",
        reason: "Could not load the invoice from Stripe. Try again.",
      };
    }
  }

  // Pre-flight: refuse irreversible states before touching Stripe or the DB.
  if (invoices.some((i) => i.stripeInvoiceStatus === "paid")) {
    return {
      kind: "failed",
      reason:
        "This campaign's invoice has already been paid. Refund the brand in Stripe before cancelling.",
    };
  }
  if (
    campaign.payouts.some((payout) =>
      isPayoutReleased(storedTransferFacts(payout)),
    )
  ) {
    return {
      kind: "failed",
      reason:
        "A payout has already been released to a creator. Reverse the transfer in Stripe before cancelling.",
    };
  }

  const unrecorded = await linkUnrecordedTransfers(campaignId);
  if (unrecorded.kind === "linked") {
    return {
      kind: "failed",
      reason:
        "A payout has already been released to a creator. Reverse the transfer in Stripe before cancelling.",
    };
  }
  if (unrecorded.kind === "unconfirmed") {
    return { kind: "failed", reason: UNCONFIRMED_TRANSFER_MESSAGE };
  }

  for (const invoice of invoices) {
    try {
      await unwindInvoice(invoice);
    } catch (error) {
      logger.error(
        { error, campaignId, invoiceId: invoice.id },
        "Failed to void Stripe invoice while cancelling campaign",
      );
      return {
        kind: "failed",
        reason: `Stripe could not void the invoice: ${stripeMessage(error)}. Check the invoice in Stripe and try again.`,
      };
    }
  }

  if (campaign.payouts.length > 0) {
    await deletePayoutsByCampaignId(campaignId);
  }

  const flipped = await flipCampaignStatus(
    campaignId,
    campaign.status as CampaignStatus,
    "cancelled",
  );
  if (flipped === 0) {
    return {
      kind: "failed",
      reason:
        "Campaign status was changed by another request. Refresh and try again.",
    };
  }

  logger.info(
    {
      campaignId,
      invoiceCount: campaign.invoices.length,
      payoutCount: campaign.payouts.length,
    },
    "Campaign cancelled: invoices unwound and pending payouts removed",
  );
  return { kind: "cancelled" };
}

async function unwindInvoice(invoice: Invoice): Promise<void> {
  const status = invoice.stripeInvoiceStatus;

  if (status === "open" || status === "uncollectible") {
    const voided = await voidStripeInvoice(
      invoice.stripeInvoiceId,
      stripeIdempotencyKey("invoice", invoice.id, {
        step: "campaign-cancel-void",
      }),
    );
    await updateInvoiceStripeFields(
      invoice.id,
      extractStripeInvoiceFields(voided),
    );
    return;
  }

  // void / null / any other terminal state: nothing to unwind.
}

function stripeMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\.+$/, "");
}
