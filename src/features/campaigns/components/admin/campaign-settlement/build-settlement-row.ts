import { stripeDashboardUrl } from "@/config/stripe";
import { isDeliverableOverdue } from "@/features/deliverables/deadline";
import type { DeliverableStatus } from "@/features/deliverables/status";
import { trackedLinkUrl } from "@/features/deliverables/tracked-link";
import {
  deliverableClicks,
  type TrackedLinkCounters,
} from "@/features/deliverables/tracked-link-clicks";
import {
  canReleaseBeforeInvoicePaid,
  isInvoiceRefundedOrCredited,
  releasablePayoutGate,
} from "@/features/payouts/eligibility";
import type { VatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import { asCents, type Cents } from "@/lib/money";
import type { SettlementRow } from "./types";

export interface BuildSettlementRowInput {
  lineItemId: string;
  brief: string;
  createdAt?: Date;
  amountCents: Cents;
  vatTreatment: VatTreatment;
  campaignCurrency: string;
  creatorOrganizationId: string;
  creatorName: string;
  creatorCurrency: string;
  fxRate: number | null;
  payoutMode: string;
  deliverable: {
    id: string;
    status: DeliverableStatus;
    deadline?: Date | null;
    publishedUrl?: string | null;
  } | null;
  today?: Date;
  trackedLink:
    | (TrackedLinkCounters & {
        slug: string;
        destinationUrl: string;
      })
    | null;
  payout: {
    id: string;
    stripeTransferId: string | null;
    transferAmount: number | null;
    transferAmountReversed: number | null;
    transferCurrency: string | null;
    selfBilling: "pending" | "issued" | "failed";
    selfBilledUrl: string | null;
    selfBilledNumber: string | null;
  } | null;
  invoiceStatus: string | null;
  invoiceFundsAvailableAt: Date | null;
  invoiceAmountRefunded: number | null;
  invoiceAmountCredited: number | null;
  campaignCancelled: boolean;
}

/**
 * Single source of truth for the `SettlementRow` projection, shared by the
 * campaign settlement page and the deliverable detail page so their
 * eligibility, tracked-link, and payout shaping stay in lockstep.
 */
export function buildSettlementRow({
  lineItemId,
  brief,
  createdAt,
  amountCents,
  vatTreatment,
  campaignCurrency,
  creatorOrganizationId,
  creatorName,
  creatorCurrency,
  fxRate,
  payoutMode,
  deliverable,
  today,
  trackedLink,
  payout,
  invoiceStatus,
  invoiceFundsAvailableAt,
  invoiceAmountRefunded,
  invoiceAmountCredited,
  campaignCancelled,
}: BuildSettlementRowInput): SettlementRow {
  const payoutShape = payout
    ? {
        id: payout.id,
        transferId: payout.stripeTransferId,
        transferUrl: payout.stripeTransferId
          ? stripeDashboardUrl(`connect/transfers/${payout.stripeTransferId}`)
          : null,
        transferAmount: asCents(payout.transferAmount),
        transferAmountReversed: asCents(payout.transferAmountReversed),
        transferCurrency: payout.transferCurrency,
        selfBilling: payout.selfBilling,
        selfBilledUrl: payout.selfBilledUrl,
        selfBilledNumber: payout.selfBilledNumber,
      }
    : null;

  const gateInput = {
    payout: { stripeTransferId: payout?.stripeTransferId ?? null },
    invoice: invoiceStatus
      ? {
          stripeInvoiceStatus: invoiceStatus,
          fundsAvailableAt: invoiceFundsAvailableAt,
          amountRefunded: invoiceAmountRefunded,
          amountCredited: invoiceAmountCredited,
        }
      : null,
    deliverable,
    lineItem: { amount: amountCents },
  };

  return {
    lineItemId,
    brief,
    createdAt,
    amountCents,
    vatTreatment,
    estimatedCents: estimateInCreatorCurrency(
      amountCents,
      campaignCurrency,
      creatorCurrency,
      fxRate,
    ),
    creatorOrganizationId,
    creatorName,
    creatorCurrency,
    payoutMode: payoutMode === "auto" ? "auto" : "manual",
    deliverable: deliverable
      ? {
          id: deliverable.id,
          status: deliverable.status,
          deadline: deliverable.deadline ?? null,
          overdue: isDeliverableOverdue(
            {
              deadline: deliverable.deadline ?? null,
              publishedUrl: deliverable.publishedUrl ?? null,
              status: deliverable.status,
            },
            today,
          ),
        }
      : null,
    trackedLink: trackedLink
      ? {
          slug: trackedLink.slug,
          destinationUrl: trackedLink.destinationUrl,
          shortUrl: trackedLinkUrl(trackedLink.slug),
        }
      : null,
    clicks: deliverableClicks(trackedLink),
    payout: payoutShape,
    eligible: payout ? releasablePayoutGate(gateInput).eligible : false,
    releasableBeforePaid:
      payout != null &&
      !campaignCancelled &&
      canReleaseBeforeInvoicePaid({
        ...gateInput,
        currency: campaignCurrency,
      }),
    invoicePaid: invoiceStatus === "paid",
    invoiceAdjusted: isInvoiceRefundedOrCredited(gateInput.invoice),
    fundsAvailableAt: invoiceFundsAvailableAt,
    campaignCancelled,
  };
}
