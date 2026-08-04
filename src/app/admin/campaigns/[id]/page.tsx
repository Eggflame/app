import Link from "next/link";
import { notFound } from "next/navigation";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { stripeDashboardUrl } from "@/config/stripe";
import { getAllBrands } from "@/features/brands/db";
import { buildCampaignActivity } from "@/features/campaigns/components/admin/campaign-settlement/activity";
import { ActivityLog } from "@/features/campaigns/components/admin/campaign-settlement/activity-log";
import { BulkSettlementProvider } from "@/features/campaigns/components/admin/campaign-settlement/bulk-settlement-provider";
import { CampaignHeader } from "@/features/campaigns/components/admin/campaign-settlement/campaign-header";
import { CampaignHeaderActions } from "@/features/campaigns/components/admin/campaign-settlement/campaign-header-actions";
import { CampaignNotes } from "@/features/campaigns/components/admin/campaign-settlement/campaign-notes";
import { MoneyStrip } from "@/features/campaigns/components/admin/campaign-settlement/money-strip";
import { NextActionCard } from "@/features/campaigns/components/admin/campaign-settlement/next-action-card";
import { SettlementTable } from "@/features/campaigns/components/admin/campaign-settlement/settlement-table";
import { buildSettlementTotals } from "@/features/campaigns/components/admin/campaign-settlement/totals";
import type { SettlementRow } from "@/features/campaigns/components/admin/campaign-settlement/types";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import {
  getCreatorsForCampaignCreate,
  verifiedCreatorsOnly,
} from "@/features/creators/db";
import { getInvoiceSummaryByCampaignId } from "@/features/invoices/db";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { releasablePayoutGate } from "@/features/payouts/eligibility";
import { RichTextContent } from "@/features/rich-text/components/rich-text-content";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { getRatesForBase } from "@/lib/fx";
import { estimateInCreatorCurrency } from "@/lib/fx-estimate";
import { getLocale } from "@/lib/locale";

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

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

  const header = (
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
          <CampaignHeaderActions campaignId={campaign.id} />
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
        {header}
        <NextActionCard
          campaign={campaignSummary}
          brandName={brandName}
          paymentTerms={paymentTerms}
          invoice={null}
          subtotal={draftTotals.subtotal}
          invoiceTotal={draftTotals.invoiceTotal}
          rows={draftRows}
        />
        <CampaignNotes
          campaignId={campaign.id}
          brandId={campaign.brandId}
          notes={campaign.internalNotes}
          updatedAt={campaign.updatedAt.getTime()}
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
      {header}
      {campaign.brief && (
        <div className="max-w-3xl text-sm text-muted-foreground">
          <RichTextContent markdown={campaign.brief} />
        </div>
      )}
      <MoneyStrip
        rows={rows}
        subtotal={subtotal}
        currency={campaign.currency}
        platformFeeAmount={campaign.platformFeeAmount}
        invoice={invoice}
        invoiceTotal={invoiceTotal}
        campaignStatus={campaign.status}
      />
      <BulkSettlementProvider>
        <NextActionCard
          campaign={campaignSummary}
          brandName={brandName}
          paymentTerms={paymentTerms}
          invoice={invoice}
          subtotal={subtotal}
          invoiceTotal={invoiceTotal}
          rows={rows}
        />
        <SettlementTable
          rows={rows}
          subtotal={subtotal}
          campaignStatus={campaign.status}
          currency={campaign.currency}
        />
      </BulkSettlementProvider>
      <CampaignNotes
        campaignId={campaign.id}
        brandId={campaign.brandId}
        notes={campaign.internalNotes}
        updatedAt={campaign.updatedAt.getTime()}
      />
      <ActivityLog events={events} />
    </div>
  );
}
