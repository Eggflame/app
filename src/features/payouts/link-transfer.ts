import type Stripe from "stripe";
import {
  isCampaignLocked,
  LOCKED_CAMPAIGN_MESSAGE,
} from "@/features/campaigns/lock";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  claimPayoutTransfer,
  getPayoutByTransferId,
  getPayoutForRelease,
  releasePayoutTransferClaim,
  setPayoutSelfBillingStatus,
} from "@/features/payouts/db";
import { readCreatorSettlement } from "@/features/payouts/settlement";
import {
  extractStripeTransferFields,
  tagTransferWithPayout,
} from "@/features/payouts/stripe";
import {
  draftForPayout,
  issueForPayout,
  SelfBillingInFlightError,
} from "@/features/self-billed-invoices/issue-for-payout";
import { isStripeError } from "@/lib/action-errors";
import { logger } from "@/lib/logger";
import { stripe } from "@/lib/stripe";

export type LinkTransferResult =
  | {
      kind: "linked";
      payoutId: string;
      campaignId: string;
      transferId: string;
      /** Null when another call holds the self-billing claim and issues it. */
      stripeInvoiceId: string | null;
    }
  | {
      kind: "issuance_failed";
      payoutId: string;
      campaignId: string;
      transferId: string;
      reason: string;
    }
  | {
      kind: "rejected";
      payoutId: string;
      transferId: string;
      reason: string;
    };

type LinkablePayout = NonNullable<
  Awaited<ReturnType<typeof getPayoutForRelease>>
>;

export type TransferLinkCheck =
  | Extract<LinkTransferResult, { kind: "rejected" }>
  | {
      kind: "ready";
      payout: LinkablePayout;
      stripeAccountId: string;
      transfer: Stripe.Transfer;
      settlement: Awaited<ReturnType<typeof readCreatorSettlement>>;
    };

export async function checkTransferLink({
  payoutId,
  transferId,
}: {
  payoutId: string;
  transferId: string;
}): Promise<TransferLinkCheck> {
  const reject = (reason: string) =>
    ({ kind: "rejected", payoutId, transferId, reason }) as const;

  const payout = await getPayoutForRelease(payoutId);
  if (!payout) {
    return reject("Payout not found");
  }
  if (payout.stripeTransferId) {
    return reject(
      `This payout is already linked to transfer ${payout.stripeTransferId}`,
    );
  }
  if (isCampaignLocked(payout.campaign)) {
    return reject(LOCKED_CAMPAIGN_MESSAGE);
  }
  const stripeAccountId = payout.lineItem?.creator?.stripeAccountId;
  if (!stripeAccountId) {
    return reject("The creator has no connected Stripe account");
  }

  const linkedPayout = await getPayoutByTransferId(transferId);
  if (linkedPayout) {
    return reject(
      `Transfer ${transferId} is already linked to payout ${linkedPayout.id}`,
    );
  }

  let transfer: Stripe.Transfer;
  try {
    transfer = await stripe.transfers.retrieve(transferId, {
      expand: ["destination_payment"],
    });
  } catch (error) {
    if (isStripeError(error) && error.code === "resource_missing") {
      return reject(`Transfer ${transferId} does not exist on Stripe`);
    }
    throw error;
  }

  const destination =
    typeof transfer.destination === "string"
      ? transfer.destination
      : transfer.destination?.id;
  if (destination !== stripeAccountId) {
    return reject(
      `Transfer ${transferId} went to ${destination ?? "no account"}, not to this creator's connected account ${stripeAccountId}`,
    );
  }
  const taggedPayoutId = transfer.metadata.payout_id;
  if (taggedPayoutId && taggedPayoutId !== payoutId) {
    return reject(
      `Transfer ${transferId} is tagged with payout ${taggedPayoutId}`,
    );
  }
  if (transfer.reversed || transfer.amount_reversed > 0) {
    return reject(`Transfer ${transferId} has been reversed`);
  }

  const settlement = await readCreatorSettlement({ transfer, stripeAccountId });

  return { kind: "ready", payout, stripeAccountId, transfer, settlement };
}

export async function linkPayoutTransfer({
  payoutId,
  transferId,
  vatTreatment,
  issuance = "issue",
}: {
  payoutId: string;
  transferId: string;
  vatTreatment?: "nl_vat_inclusive";
  issuance?: "issue" | "draft";
}): Promise<LinkTransferResult> {
  const check = await checkTransferLink({ payoutId, transferId });
  if (check.kind === "rejected") return check;

  const { payout, transfer, settlement } = check;
  const campaignId = payout.campaignId;

  const claimed = await claimPayoutTransfer(
    payoutId,
    transferId,
    extractStripeTransferFields(transfer),
    {
      creatorCurrency: settlement.creatorCurrency,
      creatorCurrencyAmount: settlement.creatorAmountCents,
    },
    vatTreatment,
  );
  if (!claimed) {
    return {
      kind: "rejected",
      payoutId,
      transferId,
      reason:
        "Another link for this payout or this transfer finished first. Reload the payout and check it before you try again.",
    };
  }

  try {
    await tagTransferWithPayout({ transferId, campaignId, payoutId });
  } catch (error) {
    await releasePayoutTransferClaim(payoutId, transferId);
    throw error;
  }

  try {
    const issued =
      issuance === "draft"
        ? await draftForPayout({ payoutId, vatTreatment })
        : await issueForPayout({ payoutId, vatTreatment });
    return {
      kind: "linked",
      payoutId,
      campaignId,
      transferId,
      stripeInvoiceId: issued.stripeInvoiceId,
    };
  } catch (error) {
    if (error instanceof SelfBillingInFlightError) {
      logger.info(
        { payoutId, transferId },
        "Self-billed invoice already being issued by an overlapping call",
      );
      return {
        kind: "linked",
        payoutId,
        campaignId,
        transferId,
        stripeInvoiceId: null,
      };
    }
    logger.error(
      { error, payoutId, transferId },
      "Self-billed invoice issuance failed after linking a transfer",
    );
    await setPayoutSelfBillingStatus(payoutId, "failed");
    await emitAdminEvent({
      type: "self_billing_failed",
      title: `Self-billed invoice issuance failed for ${payout.campaign.name}`,
      body: "Self-billed invoice issuance failed after linking a transfer. The transfer link is kept; the payout is marked retryable.",
      entity: "payout",
      entityId: payoutId,
    });
    return {
      kind: "issuance_failed",
      payoutId,
      campaignId,
      transferId,
      reason:
        "Transfer linked, but the self-billed invoice could not be issued. The payout is marked retryable.",
    };
  }
}
