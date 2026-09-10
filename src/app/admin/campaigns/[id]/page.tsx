import Link from "next/link";
import { notFound } from "next/navigation";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { DEFAULT_PAYMENT_TERMS_DAYS } from "@/config/money";
import { stripeDashboardUrl } from "@/config/stripe";
import { getAllBrands } from "@/features/brands/db";
import { buildCampaignActivity } from "@/features/campaigns/components/admin/campaign-settlement/activity";
import { ActivityLog } from "@/features/campaigns/components/admin/campaign-settlement/activity-log";
import { buildSettlementRow } from "@/features/campaigns/components/admin/campaign-settlement/build-settlement-row";
import { CampaignDetailTabs } from "@/features/campaigns/components/admin/campaign-settlement/campaign-detail-tabs";
import {
  CampaignBriefField,
  CampaignEditor,
  CampaignNotesField,
} from "@/features/campaigns/components/admin/campaign-settlement/campaign-editor";
import { CampaignHeaderActions } from "@/features/campaigns/components/admin/campaign-settlement/campaign-header-actions";
import { CampaignSettings } from "@/features/campaigns/components/admin/campaign-settlement/campaign-settings";
import { DeliverablesTable } from "@/features/campaigns/components/admin/campaign-settlement/deliverables-table";
import { deriveLifecycleStages } from "@/features/campaigns/components/admin/campaign-settlement/lifecycle-stages";
import { LifecycleTimeline } from "@/features/campaigns/components/admin/campaign-settlement/lifecycle-timeline";
import { MoneyRows } from "@/features/campaigns/components/admin/campaign-settlement/money-rows";
import { NextActionCard } from "@/features/campaigns/components/admin/campaign-settlement/next-action-card";
import { PayoutsTable } from "@/features/campaigns/components/admin/campaign-settlement/payouts-table";
import { SettlementActionsProvider } from "@/features/campaigns/components/admin/campaign-settlement/settlement-actions-provider";
import { buildSettlementTotals } from "@/features/campaigns/components/admin/campaign-settlement/totals";
import type { SettlementRow } from "@/features/campaigns/components/admin/campaign-settlement/types";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import {
  getCreatorsForCampaignCreate,
  verifiedCreatorsOnly,
} from "@/features/creators/db";
import {
  getInvoiceHistoryForCampaign,
  getInvoiceSummaryByCampaignId,
  getVoidedInvoicesForCampaign,
} from "@/features/invoices/db";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { isStripeHeldSettlementCurrency } from "@/features/payouts/settlement";
import { getStripeAvailableBalance } from "@/features/payouts/stripe";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { getRatesForBase } from "@/lib/fx";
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
  const paymentTerms =
    campaign.brand.paymentTerms ?? DEFAULT_PAYMENT_TERMS_DAYS;

  const campaignSummary = {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    currency: campaign.currency,
    brandId: campaign.brandId,
    platformFeeAmount: campaign.platformFeeAmount,
  };

  const header = (
    invoice: {
      id: string;
      stripeInvoiceStatus: string | null;
      stripeDashboardUrl: string;
    } | null = null,
  ) => (
    <EntityHeader
      name={campaign.name}
      status={campaign.status}
      fact={
        <Link
          href={`/admin/brands/${campaign.brand.organizationId}`}
          className="underline-offset-4 hover:text-foreground hover:underline"
        >
          {brandName}
        </Link>
      }
      createdAt={formatDate(campaign.createdAt, { locale })}
      actions={
        <CampaignHeaderActions
          campaignId={campaign.id}
          campaignStatus={campaign.status}
          stripeInvoiceUrl={invoice?.stripeDashboardUrl ?? null}
          invoice={
            invoice
              ? { id: invoice.id, status: invoice.stripeInvoiceStatus }
              : null
          }
        />
      }
    />
  );

  if (isDraft) {
    const [brands, allCreators, fxRates, voidedInvoices] = await Promise.all([
      getAllBrands(),
      getCreatorsForCampaignCreate(),
      getRatesForBase(campaign.currency.toUpperCase()),
      getVoidedInvoicesForCampaign(id),
    ]);
    const creators = verifiedCreatorsOnly(allCreators);

    const draftRows: SettlementRow[] = campaign.lineItems.map((li) =>
      buildSettlementRow({
        lineItemId: li.id,
        brief: li.description,
        amountCents: li.amount,
        campaignCurrency: campaign.currency,
        creatorOrganizationId: li.creator.organizationId,
        creatorName: li.creator.organization.name,
        creatorCurrency: li.creator.currency,
        fxRate: null,
        payoutMode: li.creator.payoutMode,
        deliverable: null,
        trackedLink: null,
        payout: null,
        invoiceStatus: null,
        invoiceFundsAvailableAt: null,
      }),
    );

    const draftTotals = buildSettlementTotals(
      draftRows,
      campaign.platformFeeAmount,
      null,
    );

    const lastVoided = voidedInvoices[0] ?? null;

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
          voidedInvoice={
            lastVoided
              ? { id: lastVoided.id, number: lastVoided.stripeInvoiceNumber }
              : null
          }
          availableBalanceCents={null}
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
        {voidedInvoices.length > 0 && (
          <ActivityLog
            events={buildCampaignActivity({
              campaign,
              invoice: null,
              payouts: [],
              invoiceTotal: draftTotals.invoiceTotal,
              voidedInvoices,
            })}
          />
        )}
      </div>
    );
  }

  const [rawPayouts, invoiceRaw, fxRates, invoiceHistory] = await Promise.all([
    getPayoutsByCampaignId(id),
    getInvoiceSummaryByCampaignId(id),
    getRatesForBase(campaign.currency.toUpperCase()),
    getInvoiceHistoryForCampaign(id),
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

  const rows: SettlementRow[] = campaign.lineItems.map((li) => {
    const payout = payoutByLineItem.get(li.id);
    return buildSettlementRow({
      lineItemId: li.id,
      brief: li.description,
      createdAt: li.deliverable?.createdAt,
      amountCents: li.amount,
      campaignCurrency: campaign.currency,
      creatorOrganizationId: li.creator.organizationId,
      creatorName: li.creator.organization.name,
      creatorCurrency: li.creator.currency,
      fxRate: fxRates?.[li.creator.currency.toUpperCase()] ?? null,
      payoutMode: li.creator.payoutMode,
      deliverable: li.deliverable
        ? { id: li.deliverable.id, status: li.deliverable.status }
        : null,
      trackedLink: li.deliverable?.trackedLink ?? null,
      payout: payout
        ? {
            id: payout.id,
            stripeTransferId: payout.stripeTransferId,
            transferAmount: payout.transfer?.amount ?? null,
            transferCurrency: payout.transfer?.currency ?? null,
            selfBilling: payout.selfBillingStatus,
            selfBilledUrl: payout.selfBilledInvoice?.hostedUrl ?? null,
            selfBilledNumber: payout.selfBilledInvoice?.number ?? null,
          }
        : null,
      invoiceStatus,
      invoiceFundsAvailableAt: invoice?.fundsAvailableAt ?? null,
    });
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
    voidedInvoices: invoiceHistory.filter(
      (i) => i.stripeInvoiceStatus === "void" && i.id !== invoice?.id,
    ),
  });

  const payoutCount = rows.filter((r) => r.payout).length;

  const hasUnreleasedPayout = rows.some(
    (r) => r.payout && !r.payout.transferId,
  );

  const availableBalanceCents =
    invoice?.stripeInvoiceStatus === "paid" &&
    isStripeHeldSettlementCurrency(campaign.currency) &&
    hasUnreleasedPayout
      ? await getStripeAvailableBalance(campaign.currency)
      : null;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={campaign.name} />
      {header(invoice)}
      <SettlementActionsProvider>
        <CampaignEditor
          campaignId={campaign.id}
          brandId={campaign.brandId}
          brief={campaign.brief}
          internalNotes={campaign.internalNotes}
        >
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
            <aside className="order-first lg:sticky lg:top-20 lg:order-last">
              <NextActionCard
                campaign={campaignSummary}
                brandName={brandName}
                paymentTerms={paymentTerms}
                invoice={invoice}
                subtotal={subtotal}
                invoiceTotal={invoiceTotal}
                rows={rows}
                availableBalanceCents={availableBalanceCents}
                rail={{
                  lifecycle: (
                    <LifecycleTimeline
                      stages={deriveLifecycleStages({
                        campaignStatus: campaign.status,
                        brandName,
                        activatedAt: campaign.activatedAt,
                        invoice,
                        invoiceTotal,
                        rows,
                        locale,
                      })}
                    />
                  ),
                  money: (
                    <MoneyRows
                      currency={campaign.currency}
                      moneyIn={invoiceTotal}
                      moneyOut={subtotal}
                      ourShare={campaign.platformFeeAmount}
                    />
                  ),
                }}
              />
            </aside>
            <div className="min-w-0 space-y-8">
              <CampaignDetailTabs
                deliverableCount={rows.length}
                payoutCount={payoutCount}
                deliverables={
                  <div className="space-y-6">
                    <CampaignBriefField />
                    <DeliverablesTable
                      rows={rows}
                      campaignId={campaign.id}
                      campaignStatus={campaign.status}
                      currency={campaign.currency}
                    />
                  </div>
                }
                payouts={
                  <PayoutsTable rows={rows} currency={campaign.currency} />
                }
                settings={
                  <CampaignSettings
                    campaignId={campaign.id}
                    status={campaign.status}
                    currency={campaign.currency}
                    referenceId={campaign.referenceId}
                    paymentTerms={paymentTerms}
                    activatedAt={
                      campaign.activatedAt ?? invoice?.createdAt ?? null
                    }
                    completedAt={campaign.completedAt}
                    brand={{
                      organizationId: campaign.brand.organizationId,
                      name: brandName,
                    }}
                    invoices={invoiceHistory}
                    locale={locale}
                  />
                }
              />
              <CampaignNotesField />
            </div>
          </div>
          <ActivityLog events={events} />
        </CampaignEditor>
      </SettlementActionsProvider>
    </div>
  );
}
