import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ChannelHandleLink } from "@/components/shared/channel-handle-link";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { buildSettlementRow } from "@/features/campaigns/components/admin/campaign-settlement/build-settlement-row";
import { DeliverableDetail } from "@/features/campaigns/components/admin/campaign-settlement/deliverable-detail";
import type { ActivityEvent } from "@/features/campaigns/components/admin/campaign-settlement/types";
import { isCampaignLocked } from "@/features/campaigns/lock";
import {
  getAdminDeliverableDetail,
  getTrackedLinkDailyClicks,
} from "@/features/deliverables/db";
import { toDeliverablePublication } from "@/features/deliverables/publication";
import {
  dailyClicksWindowStart,
  fillDailyClicks,
} from "@/features/deliverables/tracked-link-daily-clicks";
import { getInvoiceSummaryByCampaignId } from "@/features/invoices/db";
import { deriveVatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatCurrency } from "@/lib/format";
import { getRatesForBase } from "@/lib/fx";
import { getLocale } from "@/lib/locale";
import { asCents } from "@/lib/money";
import { whenObjectId } from "@/lib/object-id";

const loadDeliverable = cache(whenObjectId(getAdminDeliverableDetail));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; deliverableId: string }>;
}): Promise<Metadata> {
  await requireAdmin();
  const { id, deliverableId } = await params;
  const deliverable = await loadDeliverable(deliverableId);
  if (!deliverable || deliverable.lineItem.campaignId !== id) {
    return { title: "Campaigns" };
  }
  const { lineItem } = deliverable;
  return {
    title: `${lineItem.description}, ${lineItem.creator.organization.name} · ${lineItem.campaign.name}`,
  };
}

export default async function AdminDeliverableDetailPage({
  params,
}: {
  params: Promise<{ id: string; deliverableId: string }>;
}) {
  await requireAdmin();

  const { id, deliverableId } = await params;

  const deliverable = await loadDeliverable(deliverableId);
  if (!deliverable || deliverable.lineItem.campaignId !== id) {
    notFound();
  }

  const { lineItem } = deliverable;
  const campaign = lineItem.campaign;
  const creator = lineItem.creator;
  const creatorName = creator.organization.name;
  const title = lineItem.description;
  // Older deliverables were seeded with the line item name as their brief.
  const description =
    deliverable.description === title ? "" : deliverable.description;

  const today = new Date();
  const [invoiceRaw, fxRates, locale, dailyClickRows] = await Promise.all([
    getInvoiceSummaryByCampaignId(id),
    getRatesForBase(campaign.currency.toUpperCase()),
    getLocale(),
    deliverable.trackedLink
      ? getTrackedLinkDailyClicks(
          deliverable.trackedLink.id,
          dailyClicksWindowStart(today),
        )
      : [],
  ]);
  const dailyClicks = deliverable.trackedLink
    ? fillDailyClicks(dailyClickRows, today)
    : null;
  const invoiceStatus = invoiceRaw?.stripeInvoiceStatus ?? null;
  const invoiceHref = invoiceRaw ? `/admin/invoices/${invoiceRaw.id}` : null;

  const payout =
    lineItem.payouts.find((p) => p.stripeTransferId) ??
    lineItem.payouts[0] ??
    null;
  const transfer =
    payout?.stripeTransferId && payout.stripeTransferAmount != null
      ? {
          amount: asCents(payout.stripeTransferAmount),
          currency: payout.stripeTransferCurrency ?? payout.currency,
          created: payout.stripeTransferCreatedAt ?? payout.createdAt,
        }
      : null;

  const deliverableSummary = {
    id: deliverable.id,
    status: deliverable.status,
    deadline: deliverable.deadline,
    publishedUrl: deliverable.publishedUrl,
  };

  const row = buildSettlementRow({
    lineItemId: lineItem.id,
    brief: title,
    createdAt: deliverable.createdAt,
    amountCents: asCents(lineItem.amount),
    vatTreatment: deriveVatTreatment(creator),
    campaignCurrency: campaign.currency,
    creatorOrganizationId: creator.organizationId,
    creatorName,
    creatorCurrency: creator.currency,
    fxRate: fxRates?.[creator.currency.toUpperCase()] ?? null,
    payoutMode: creator.payoutMode,
    deliverable: deliverableSummary,
    today,
    trackedLink: deliverable.trackedLink,
    payout: payout
      ? {
          id: payout.id,
          stripeTransferId: payout.stripeTransferId,
          transferAmount: transfer?.amount ?? null,
          transferAmountReversed:
            asCents(payout.transferAmountReversed) ?? null,
          transferCurrency: transfer?.currency ?? null,
          selfBilling: payout.selfBillingStatus,
          selfBilledUrl:
            payout.selfBilledInvoice?.stripeInvoiceHostedUrl ?? null,
          selfBilledNumber:
            payout.selfBilledInvoice?.stripeInvoiceNumber ?? null,
        }
      : null,
    invoiceStatus,
    invoiceFundsAvailableAt: invoiceRaw?.fundsAvailableAt ?? null,
    invoiceAmountRefunded: invoiceRaw?.amountRefunded ?? null,
    invoiceAmountCredited: invoiceRaw?.amountCredited ?? null,
    campaignCancelled: campaign.status === "cancelled",
  });

  const publication = toDeliverablePublication(deliverable);

  const events: ActivityEvent[] = [
    { id: "created", at: deliverable.createdAt, label: "Deliverable created" },
  ];
  if (publication) {
    events.push({
      id: "published",
      at: publication.publishedAt,
      label: publication.channel ? (
        <>
          Published on{" "}
          <ChannelHandleLink
            platform={publication.channel.platform}
            handle={publication.channel.handle}
            url={publication.channel.url}
          />
        </>
      ) : (
        "Published"
      ),
    });
  }
  if (deliverable.trackedLink) {
    events.push({
      id: "link-minted",
      at: deliverable.trackedLink.createdAt,
      label: "Short link minted",
    });
  }
  if (deliverable.status === "approved" && deliverable.approvedAt) {
    events.push({
      id: "approved",
      at: deliverable.approvedAt,
      label: "Deliverable approved",
    });
  }
  if (payout && transfer) {
    events.push({
      id: "released",
      at: transfer.created,
      label: `Released ${formatCurrency(transfer.amount, transfer.currency)} to ${creatorName}`,
    });
    if (payout.selfBillingStatus === "issued" && payout.selfBilledInvoice) {
      events.push({
        id: "self-billed",
        at: payout.selfBilledInvoice.createdAt,
        label: payout.selfBilledInvoice.stripeInvoiceNumber
          ? `Invoice ${payout.selfBilledInvoice.stripeInvoiceNumber} issued`
          : "Self-billed invoice issued",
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
      <BreadcrumbOverride segment={deliverableId} label={title} />
      <DeliverableDetail
        deliverableId={deliverable.id}
        campaignId={campaign.id}
        title={title}
        description={description}
        deadline={deliverable.deadline}
        publishedUrl={deliverable.publishedUrl}
        row={row}
        transferAttempted={lineItem.payouts.some((p) => p.transferAttemptedAt)}
        releaseClaimed={Boolean(deliverable.releaseClaimedAt)}
        currency={campaign.currency}
        campaignStatus={campaign.status}
        cancelledAt={campaign.cancelledAt}
        archivedAt={campaign.archivedAt}
        locked={isCampaignLocked(campaign)}
        brandName={campaign.brand.organization.name}
        locale={locale}
        publication={{
          current: publication,
          channelId: deliverable.channelId,
          channels: creator.channels,
        }}
        events={events}
        invoiceHref={invoiceHref}
        dailyClicks={dailyClicks}
        dates={{
          approvedAt: deliverable.approvedAt,
          releasedAt: transfer?.created ?? null,
          invoicedAt: payout?.selfBilledInvoice?.createdAt ?? null,
        }}
      />
    </>
  );
}
