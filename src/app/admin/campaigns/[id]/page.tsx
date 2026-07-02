import { notFound } from "next/navigation";
import { DetailHeader } from "@/components/shared/admin/shared/detail-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { stripeDashboardUrl } from "@/config/stripe";
import { getAllBrands } from "@/features/brands/db";
import { buildCampaignActivity } from "@/features/campaigns/components/admin/campaign-settlement/activity";
import { ActivityLog } from "@/features/campaigns/components/admin/campaign-settlement/activity-log";
import { CampaignHeaderActions } from "@/features/campaigns/components/admin/campaign-settlement/campaign-header-actions";
import { MoneyStrip } from "@/features/campaigns/components/admin/campaign-settlement/money-strip";
import { NextActionCard } from "@/features/campaigns/components/admin/campaign-settlement/next-action-card";
import { SettlementTable } from "@/features/campaigns/components/admin/campaign-settlement/settlement-table";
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
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { convertCents, getRatesForBase } from "@/lib/fx";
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
  const brandName = campaign.brand?.organization.name ?? "No brand";
  const paymentTerms = campaign.brand?.paymentTerms ?? 30;

  const campaignSummary = {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    currency: campaign.currency,
    brandId: campaign.brandId,
    platformFeeAmount: campaign.platformFeeAmount,
  };

  const header = (
    <DetailHeader
      name={campaign.name}
      status={campaign.status}
      showAvatar={false}
      subtitle={
        <>
          <span>{brandName}</span>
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
      creatorName: li.creator.organization.name,
      creatorCurrency: li.creator.currency,
      payoutMode: li.creator.payoutMode === "auto" ? "auto" : "manual",
      deliverable: null,
      payout: null,
    }));

    return (
      <div className="container mx-auto space-y-6">
        <BreadcrumbOverride segment={id} label={campaign.name} />
        {header}
        <NextActionCard
          campaign={campaignSummary}
          brandName={brandName}
          paymentTerms={paymentTerms}
          invoice={null}
          invoiceTotal={
            draftRows.reduce((sum, r) => sum + r.amountCents, 0) +
            campaign.platformFeeAmount
          }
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

  const [rawPayouts, invoiceRaw] = await Promise.all([
    getPayoutsByCampaignId(id),
    getInvoiceSummaryByCampaignId(id),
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
    payouts
      .filter((p) => p.lineItem?.id)
      .map((p) => [p.lineItem?.id as string, p]),
  );

  const rows: SettlementRow[] = await Promise.all(
    campaign.lineItems.map(async (li) => {
      const payout = payoutByLineItem.get(li.id);
      const estimatedCents =
        li.creator.currency.toUpperCase() === campaign.currency.toUpperCase()
          ? null
          : await convertCents(
              li.amount,
              campaign.currency,
              li.creator.currency,
            );
      return {
        lineItemId: li.id,
        brief: li.deliverable?.description ?? li.description,
        amountCents: li.amount,
        estimatedCents,
        creatorName: li.creator.organization.name,
        creatorCurrency: li.creator.currency,
        payoutMode:
          li.creator.payoutMode === "auto"
            ? ("auto" as const)
            : ("manual" as const),
        deliverable: li.deliverable
          ? { id: li.deliverable.id, status: li.deliverable.status }
          : null,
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
      };
    }),
  );

  const subtotal = rows.reduce((sum, r) => sum + r.amountCents, 0);
  const invoiceTotal =
    invoice?.stripeInvoiceAmountDue && invoice.stripeInvoiceAmountDue > 0
      ? invoice.stripeInvoiceAmountDue
      : subtotal + campaign.platformFeeAmount;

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
        <p className="max-w-3xl text-sm text-muted-foreground">
          {campaign.brief}
        </p>
      )}
      <MoneyStrip
        rows={rows}
        currency={campaign.currency}
        platformFeeAmount={campaign.platformFeeAmount}
        invoice={invoice}
        invoiceTotal={invoiceTotal}
        campaignStatus={campaign.status}
      />
      <NextActionCard
        campaign={campaignSummary}
        brandName={brandName}
        paymentTerms={paymentTerms}
        invoice={invoice}
        invoiceTotal={invoiceTotal}
        rows={rows}
      />
      <SettlementTable
        rows={rows}
        campaignStatus={campaign.status}
        currency={campaign.currency}
        invoiceStatus={invoice?.stripeInvoiceStatus ?? null}
      />
      <ActivityLog events={events} />
    </div>
  );
}
