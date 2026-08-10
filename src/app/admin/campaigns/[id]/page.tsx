import Link from "next/link";
import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { stripeDashboardUrl } from "@/config/stripe";
import { getAllBrands } from "@/features/brands/db";
import { buildCampaignActivity } from "@/features/campaigns/components/admin/campaign-settlement/activity";
import { ActivityLog } from "@/features/campaigns/components/admin/campaign-settlement/activity-log";
import { BulkSettlementProvider } from "@/features/campaigns/components/admin/campaign-settlement/bulk-settlement-provider";
import { CampaignBriefNotesForm } from "@/features/campaigns/components/admin/campaign-settlement/campaign-brief-notes-form";
import { CampaignHeader } from "@/features/campaigns/components/admin/campaign-settlement/campaign-header";
import { CampaignHeaderActions } from "@/features/campaigns/components/admin/campaign-settlement/campaign-header-actions";
import { MoneyStrip } from "@/features/campaigns/components/admin/campaign-settlement/money-strip";
import { NextActionCard } from "@/features/campaigns/components/admin/campaign-settlement/next-action-card";
import {
  PrototypeSplit,
  type ProtoVariant,
} from "@/features/campaigns/components/admin/campaign-settlement/prototype/split-page";
import { PrototypeSwitcher } from "@/features/campaigns/components/admin/campaign-settlement/prototype/switcher";
import { SettlementTable } from "@/features/campaigns/components/admin/campaign-settlement/settlement-table";
import { buildSettlementTotals } from "@/features/campaigns/components/admin/campaign-settlement/totals";
import type { SettlementRow } from "@/features/campaigns/components/admin/campaign-settlement/types";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import {
  getCreatorsForCampaignCreate,
  verifiedCreatorsOnly,
} from "@/features/creators/db";
import { trackedLinkUrl } from "@/features/deliverables/tracked-link";
import { getInvoiceSummaryByCampaignId } from "@/features/invoices/db";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { getRatesForBase } from "@/lib/fx";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import { getLocale } from "@/lib/locale";

export default async function CampaignDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ variant?: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const { variant } = await searchParams;
  const protoVariant: ProtoVariant | null = variant === "e4" ? "e4" : null;

  const [campaign, locale] = await Promise.all([
    getAdminCampaignWithRelations(id),
    getLocale(),
  ]);

  if (!campaign) {
    notFound();
  }

  const isDraft = campaign.status === "draft";
  const brandName = campaign.brand.organization.name;
  const paymentTerms = campaign.brand.paymentTerms ?? 30;

  const campaignSummary = {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    currency: campaign.currency,
    brandId: campaign.brandId,
    platformFeeAmount: campaign.platformFeeAmount,
  };

  const header = (stripeInvoiceUrl: string | null = null) => (
    <CampaignHeader
      campaignId={campaign.id}
      brandId={campaign.brandId}
      name={campaign.name}
      status={campaign.status}
      canRename={!isDraft}
      subtitle={
        <>
          <Link
            href={`/admin/brands/${campaign.brand.organizationId}`}
            className="underline-offset-4 hover:text-foreground hover:underline"
          >
            {brandName}
          </Link>
          {campaign.referenceId && (
            <>
              <span className="text-muted-foreground">·</span>
              <span className="font-mono text-xs">{campaign.referenceId}</span>
            </>
          )}
          <span className="text-muted-foreground">·</span>
          <span>Created {formatDate(campaign.createdAt, { locale })}</span>
        </>
      }
      actions={
        campaign.status === "active" && (
          <CampaignHeaderActions
            campaignId={campaign.id}
            stripeInvoiceUrl={stripeInvoiceUrl}
          />
        )
      }
    />
  );

  if (isDraft) {
    const [brands, allCreators, fxRates] = await Promise.all([
      getAllBrands(),
      getCreatorsForCampaignCreate(),
      getRatesForBase(campaign.currency.toUpperCase()),
    ]);
    const creators = verifiedCreatorsOnly(allCreators);

    const draftRows: SettlementRow[] = campaign.lineItems.map((li) => ({
      lineItemId: li.id,
      brief: li.description,
      amountCents: li.amount,
      estimatedCents: null,
      creatorOrganizationId: li.creator.organizationId,
      creatorName: li.creator.organization.name,
      creatorCurrency: li.creator.currency,
      payoutMode: li.creator.payoutMode === "auto" ? "auto" : "manual",
      deliverable: null,
      trackedLink: null,
      payout: null,
      eligible: false,
      invoicePaid: false,
    }));

    const draftTotals = buildSettlementTotals(
      draftRows,
      campaign.platformFeeAmount,
      null,
    );

    return (
      <div className="container mx-auto space-y-6">
        <BreadcrumbOverride segment={id} label={campaign.name} />
        {header()}
        <NextActionCard
          campaign={campaignSummary}
          brandName={brandName}
          paymentTerms={paymentTerms}
          invoice={null}
          subtotal={draftTotals.subtotal}
          invoiceTotal={draftTotals.invoiceTotal}
          rows={draftRows}
        />
        <EditCampaignForm
          initialData={campaign}
          brands={brands}
          creators={creators}
          lineItems={campaign.lineItems.map((li) => ({
            id: li.id,
            description: li.description,
            amount: li.amount,
            creatorId: li.creatorId,
          }))}
          fxRates={fxRates}
        />
      </div>
    );
  }

  const [rawPayouts, invoiceRaw, fxRates] = await Promise.all([
    getPayoutsByCampaignId(id),
    getInvoiceSummaryByCampaignId(id),
    getRatesForBase(campaign.currency.toUpperCase()),
  ]);
  const payouts = rawPayouts.length > 0 ? toEnrichedPayouts(rawPayouts) : [];
  const invoice = invoiceRaw
    ? {
        ...invoiceRaw,
        stripeDashboardUrl: stripeDashboardUrl(
          `invoices/${invoiceRaw.stripeInvoiceId}`,
        ),
      }
    : null;

  const payoutByLineItem = new Map(
    payouts.flatMap((p) =>
      p.lineItem?.id ? [[p.lineItem.id, p] as const] : [],
    ),
  );

  const invoiceStatus = invoice?.stripeInvoiceStatus ?? null;
  const invoicePaid = invoiceStatus === "paid";

  const rows: SettlementRow[] = campaign.lineItems.map((li): SettlementRow => {
    const payout = payoutByLineItem.get(li.id);
    const estimatedCents = estimateInCreatorCurrency(
      li.amount,
      campaign.currency,
      li.creator.currency,
      fxRates?.[li.creator.currency.toUpperCase()] ?? null,
    );
    const deliverable = li.deliverable
      ? { id: li.deliverable.id, status: li.deliverable.status }
      : null;
    const trackedLink = li.deliverable?.trackedLink
      ? {
          slug: li.deliverable.trackedLink.slug,
          destinationUrl: li.deliverable.trackedLink.destinationUrl,
          shortUrl: trackedLinkUrl(li.deliverable.trackedLink.slug),
        }
      : null;
    return {
      lineItemId: li.id,
      brief: li.deliverable?.description ?? li.description,
      amountCents: li.amount,
      estimatedCents,
      creatorOrganizationId: li.creator.organizationId,
      creatorName: li.creator.organization.name,
      creatorCurrency: li.creator.currency,
      payoutMode: li.creator.payoutMode === "auto" ? "auto" : "manual",
      deliverable,
      trackedLink,
      payout: payout
        ? {
            id: payout.id,
            transferId: payout.stripeTransferId,
            transferUrl: payout.stripeTransferId
              ? stripeDashboardUrl(
                  `connect/transfers/${payout.stripeTransferId}`,
                )
              : null,
            transferAmount: payout.transfer?.amount ?? null,
            transferCurrency: payout.transfer?.currency ?? null,
            selfBilling: payout.selfBillingStatus,
            selfBilledUrl: payout.selfBilledInvoice?.hostedUrl ?? null,
            selfBilledNumber: payout.selfBilledInvoice?.number ?? null,
          }
        : null,
      eligible: payout
        ? releasablePayoutGate({
            payout: { stripeTransferId: payout.stripeTransferId },
            invoice: invoiceStatus
              ? { stripeInvoiceStatus: invoiceStatus }
              : null,
            deliverable,
            lineItem: { amount: li.amount },
          }).eligible
        : false,
      invoicePaid,
    };
  });

  const { subtotal, invoiceTotal } = buildSettlementTotals(
    rows,
    campaign.platformFeeAmount,
    invoice,
  );

  const events = buildCampaignActivity({
    campaign,
    invoice,
    payouts,
    invoiceTotal,
  });

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={campaign.name} />
      {header(invoice?.stripeDashboardUrl ?? null)}
      {protoVariant ? (
        <PrototypeSplit
          rows={rows}
          currency={campaign.currency}
          platformFeeAmount={campaign.platformFeeAmount}
          invoice={invoice}
          campaignStatus={campaign.status}
          brief={campaign.brief}
          internalNotes={campaign.internalNotes}
          events={events}
        />
      ) : (
        <BulkSettlementProvider>
          <MoneyStrip
            rows={rows}
            subtotal={subtotal}
            currency={campaign.currency}
            platformFeeAmount={campaign.platformFeeAmount}
            invoice={invoice}
            invoiceTotal={invoiceTotal}
            campaignStatus={campaign.status}
            footer={
              <NextActionCard
                campaign={campaignSummary}
                brandName={brandName}
                paymentTerms={paymentTerms}
                invoice={invoice}
                subtotal={subtotal}
                invoiceTotal={invoiceTotal}
                rows={rows}
                embedded
              />
            }
          />
          <SettlementTable
            rows={rows}
            subtotal={subtotal}
            campaignStatus={campaign.status}
            currency={campaign.currency}
          />
          <CampaignBriefNotesForm
            campaignId={campaign.id}
            brandId={campaign.brandId}
            brief={campaign.brief}
            internalNotes={campaign.internalNotes}
            updatedAt={campaign.updatedAt.getTime()}
          />
          <ActivityLog events={events} />
        </BulkSettlementProvider>
      )}
      <PrototypeSwitcher current={protoVariant ?? "current"} />
    </div>
  );
}
