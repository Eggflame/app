import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { stripeDashboardUrl } from "@/config/stripe";
import { DeliverableDetail } from "@/features/campaigns/components/admin/campaign-settlement/deliverable-detail";
import type {
  ActivityEvent,
  SettlementRow,
} from "@/features/campaigns/components/admin/campaign-settlement/types";
import { getAdminDeliverableDetail } from "@/features/deliverables/db";
import { toDeliverablePublication } from "@/features/deliverables/publication";
import { trackedLinkUrl } from "@/features/deliverables/tracked-link";
import { getInvoiceSummaryByCampaignId } from "@/features/invoices/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency } from "@/lib/format";
import { getRatesForBase } from "@/lib/fx";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";

export default async function AdminDeliverableDetailPage({
  params,
}: {
  params: Promise<{ id: string; deliverableId: string }>;
}) {
  await requireAdmin();

  const { id, deliverableId } = await params;

  const deliverable = await getAdminDeliverableDetail(deliverableId);
  if (!deliverable || deliverable.lineItem.campaignId !== id) {
    notFound();
  }

  const { lineItem } = deliverable;
  const campaign = lineItem.campaign;
  const creator = lineItem.creator;
  const creatorName = creator.organization.name;

  const [invoiceRaw, fxRates] = await Promise.all([
    getInvoiceSummaryByCampaignId(id),
    getRatesForBase(campaign.currency.toUpperCase()),
  ]);
  const invoiceStatus = invoiceRaw?.stripeInvoiceStatus ?? null;
  const invoicePaid = invoiceStatus === "paid";

  const payout =
    lineItem.payouts.find((p) => p.stripeTransferId) ??
    lineItem.payouts[0] ??
    null;
  const transfer =
    payout?.stripeTransferId && payout.stripeTransferAmount != null
      ? {
          amount: payout.stripeTransferAmount,
          currency: payout.stripeTransferCurrency ?? payout.currency,
          created: payout.stripeTransferCreatedAt ?? payout.createdAt,
        }
      : null;

  const deliverableSummary = { id: deliverable.id, status: deliverable.status };

  const row: SettlementRow = {
    lineItemId: lineItem.id,
    brief: deliverable.description,
    amountCents: lineItem.amount,
    estimatedCents: estimateInCreatorCurrency(
      lineItem.amount,
      campaign.currency,
      creator.currency,
      fxRates?.[creator.currency.toUpperCase()] ?? null,
    ),
    creatorOrganizationId: creator.organizationId,
    creatorName,
    creatorCurrency: creator.currency,
    payoutMode: creator.payoutMode === "auto" ? "auto" : "manual",
    deliverable: deliverableSummary,
    trackedLink: deliverable.trackedLink
      ? {
          slug: deliverable.trackedLink.slug,
          destinationUrl: deliverable.trackedLink.destinationUrl,
          shortUrl: trackedLinkUrl(deliverable.trackedLink.slug),
          expiresAt: deliverable.trackedLink.expiresAt,
        }
      : null,
    payout: payout
      ? {
          id: payout.id,
          transferId: payout.stripeTransferId,
          transferUrl: payout.stripeTransferId
            ? stripeDashboardUrl(`connect/transfers/${payout.stripeTransferId}`)
            : null,
          transferAmount: transfer?.amount ?? null,
          transferCurrency: transfer?.currency ?? null,
          selfBilling: payout.selfBillingStatus,
          selfBilledUrl:
            payout.selfBilledInvoice?.stripeInvoiceHostedUrl ?? null,
          selfBilledNumber:
            payout.selfBilledInvoice?.stripeInvoiceNumber ?? null,
        }
      : null,
    eligible: payout
      ? releasablePayoutGate({
          payout: { stripeTransferId: payout.stripeTransferId },
          invoice: invoiceStatus
            ? { stripeInvoiceStatus: invoiceStatus }
            : null,
          deliverable: deliverableSummary,
          lineItem: { amount: lineItem.amount },
        }).eligible
      : false,
    invoicePaid,
  };

  const publication = toDeliverablePublication(deliverable);

  const events: ActivityEvent[] = [
    { id: "created", at: deliverable.createdAt, label: "Deliverable created" },
  ];
  if (publication) {
    events.push({
      id: "published",
      at: publication.publishedAt,
      label: publication.channel
        ? `Published on ${publication.channel.handle}`
        : "Published",
      action: { label: "View post", href: publication.url },
    });
  }
  if (deliverable.trackedLink) {
    events.push({
      id: "link-minted",
      at: deliverable.trackedLink.createdAt,
      label: `Short link minted · ${trackedLinkUrl(deliverable.trackedLink.slug).replace(/^https?:\/\//, "")}`,
    });
  }
  if (deliverable.status === "approved") {
    events.push({
      id: "approved",
      at: deliverable.approvedAt ?? deliverable.updatedAt,
      label: "Deliverable approved",
    });
  }
  if (payout && transfer) {
    events.push({
      id: "released",
      at: transfer.created,
      label: `Released ${formatCurrency(transfer.amount, transfer.currency)} to ${creatorName}`,
      action: row.payout?.transferUrl
        ? { label: "Stripe transfer", href: row.payout.transferUrl }
        : undefined,
    });
    if (payout.selfBillingStatus === "issued" && payout.selfBilledInvoice) {
      events.push({
        id: "self-billed",
        at: transfer.created,
        label: payout.selfBilledInvoice.stripeInvoiceNumber
          ? `Self-billed invoice ${payout.selfBilledInvoice.stripeInvoiceNumber} issued`
          : "Self-billed invoice issued",
        action: payout.selfBilledInvoice.stripeInvoiceHostedUrl
          ? {
              label: "View invoice",
              href: payout.selfBilledInvoice.stripeInvoiceHostedUrl,
            }
          : undefined,
      });
    }
    if (payout.selfBillingStatus === "failed") {
      events.push({
        id: "self-billed-failed",
        at: transfer.created,
        label: "Self-billed invoice failed",
      });
    }
  }

  return (
    <>
      <BreadcrumbOverride segment={id} label={campaign.name} />
      <BreadcrumbOverride segment={deliverableId} label={row.brief} />
      <DeliverableDetail
        row={row}
        currency={campaign.currency}
        campaignId={campaign.id}
        campaignName={campaign.name}
        campaignStatus={campaign.status}
        publication={{
          current: publication,
          channelId: deliverable.channelId,
          channels: creator.channels,
        }}
        clicks={
          deliverable.trackedLink
            ? {
                total: deliverable.trackedLink.clickCount,
                filtered: deliverable.trackedLink.filteredClickCount,
              }
            : null
        }
        events={events}
      />
    </>
  );
}
