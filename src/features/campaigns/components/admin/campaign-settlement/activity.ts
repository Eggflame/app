import type { CampaignStatus } from "@/features/campaigns/status";
import type { DeliverableStatus } from "@/features/deliverables/status";
import type { EnrichedPayout } from "@/features/payouts/db";
import { formatCurrency } from "@/lib/format";
import type { Cents } from "@/lib/money";
import type { ActivityEvent, InvoiceSummary } from "./types";

type VoidedInvoice = {
  id: string;
  stripeInvoiceNumber: string | null;
  stripeInvoiceVoidedAt: Date | null;
  updatedAt: Date;
};

/**
 * Every void invoice belongs in the activity feed, the current one included:
 * cancelling a campaign voids its current invoice without replacing it.
 */
export function voidedInvoicesForActivity<
  T extends VoidedInvoice & { stripeInvoiceStatus: string | null },
>(invoiceHistory: T[]): T[] {
  return invoiceHistory.filter((i) => i.stripeInvoiceStatus === "void");
}

type ActivityCampaign = {
  status: CampaignStatus;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  activatedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  lineItems: {
    amount: number;
    deliverable: {
      status: DeliverableStatus;
      updatedAt: Date;
      approvedAt: Date | null;
    } | null;
    creator: { organization: { name: string } };
  }[];
};

/**
 * Derives the activity feed from persisted timestamps. There is no event
 * table; approval times use the deliverable's approvedAt, falling back to
 * updatedAt for rows approved before that field existed (later writes such as
 * publication facts move updatedAt, so it is not a reliable approval time),
 * and self-billed issuance approximates to the transfer time it immediately
 * follows.
 */
export function buildCampaignActivity({
  campaign,
  invoice,
  payouts,
  invoiceTotal,
  voidedInvoices = [],
}: {
  campaign: ActivityCampaign;
  invoice: InvoiceSummary | null;
  payouts: EnrichedPayout[];
  invoiceTotal: Cents;
  voidedInvoices?: VoidedInvoice[];
}): ActivityEvent[] {
  const events: ActivityEvent[] = [
    {
      id: "created",
      at: campaign.createdAt,
      label: "Draft campaign created",
    },
  ];

  if (campaign.activatedAt) {
    events.push({
      id: "activated",
      at: campaign.activatedAt,
      label: "Campaign activated · payouts seeded",
    });
  }

  if (invoice) {
    events.push({
      id: "invoice-created",
      at: invoice.createdAt,
      label: `Invoice created · ${formatCurrency(invoiceTotal, invoice.currency)}`,
      action: { label: "Stripe invoice", href: invoice.stripeDashboardUrl },
    });
    if (invoice.stripeInvoicePaidAt) {
      events.push({
        id: "invoice-paid",
        at: invoice.stripeInvoicePaidAt,
        label: "Invoice paid by brand",
        action: { label: "Stripe invoice", href: invoice.stripeDashboardUrl },
      });
    }
  }

  for (const voided of voidedInvoices) {
    events.push({
      id: `invoice-voided-${voided.id}`,
      at: voided.stripeInvoiceVoidedAt ?? voided.updatedAt,
      label: voided.stripeInvoiceNumber
        ? `Invoice ${voided.stripeInvoiceNumber} voided`
        : "Invoice voided",
    });
  }

  campaign.lineItems.forEach((li, index) => {
    if (li.deliverable?.status === "approved") {
      events.push({
        id: `approved-${index}`,
        at: li.deliverable.approvedAt ?? li.deliverable.updatedAt,
        label: `Approved ${li.creator.organization.name}'s deliverable`,
      });
    }
  });

  for (const payout of payouts) {
    if (!payout.transfer) continue;
    events.push({
      id: `released-${payout.id}`,
      at: payout.transfer.created,
      label: `Released ${formatCurrency(payout.transfer.amount, payout.transfer.currency)} to ${payout.creator.name}`,
    });
    if (payout.selfBillingStatus === "issued" && payout.selfBilledInvoice) {
      const invoiceLabel = payout.selfBilledInvoice.number
        ? `Self-billed invoice ${payout.selfBilledInvoice.number} issued for ${payout.creator.name}`
        : `Self-billed invoice issued for ${payout.creator.name}`;
      events.push({
        id: `self-billed-${payout.id}`,
        at: payout.transfer.created,
        label: invoiceLabel,
        action: payout.selfBilledInvoice.hostedUrl
          ? { label: "View invoice", href: payout.selfBilledInvoice.hostedUrl }
          : undefined,
      });
    }
    if (payout.selfBillingStatus === "failed") {
      events.push({
        id: `self-billed-failed-${payout.id}`,
        at: payout.transfer.created,
        label: `Self-billed invoice for ${payout.creator.name} failed`,
      });
    }
  }

  if (campaign.completedAt) {
    events.push({
      id: "completed",
      at: campaign.completedAt,
      label: "Campaign completed · invoice paid, deliverables approved",
    });
  }

  if (campaign.status === "cancelled") {
    events.push({
      id: "cancelled",
      at: campaign.cancelledAt ?? campaign.updatedAt,
      label: "Campaign cancelled",
    });
  }

  return events;
}
