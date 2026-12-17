// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { EntityHeader } from "@/components/shared/entity-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { TextLink } from "@/components/shared/text-link";
import { stripeDashboardUrl } from "@/config/stripe";
import { getAllBrands } from "@/features/brands/db";
import { deriveBrandVatTreatment } from "@/features/brands/vat-treatment";
import {
  buildCampaignActivity,
  voidedInvoicesForActivity,
} from "@/features/campaigns/components/admin/campaign-settlement/activity";
import { ActivityLog } from "@/features/campaigns/components/admin/campaign-settlement/activity-log";
import { buildSettlementRow } from "@/features/campaigns/components/admin/campaign-settlement/build-settlement-row";
import { CampaignDetailTabs } from "@/features/campaigns/components/admin/campaign-settlement/campaign-detail-tabs";
import {
  CampaignBriefField,
  CampaignDestinationField,
  CampaignEditor,
  CampaignNotesField,
  CampaignTargetDateField,
} from "@/features/campaigns/components/admin/campaign-settlement/campaign-editor";
import { CampaignHeaderActions } from "@/features/campaigns/components/admin/campaign-settlement/campaign-header-actions";
import { DeliverablesTable } from "@/features/campaigns/components/admin/campaign-settlement/deliverables-table";
import { InvoiceFacts } from "@/features/campaigns/components/admin/campaign-settlement/invoice-facts";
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
import { campaignDisplayStatus } from "@/features/campaigns/display-status";
import {
  isCampaignLocked,
  lockedReleaseMessage,
} from "@/features/campaigns/lock";
import {
  getCreatorsForCampaignCreate,
  verifiedCreatorsOnly,
} from "@/features/creators/db";
import {
  getInvoiceHistoryForCampaign,
  getInvoiceSummaryByCampaignId,
  getVoidedInvoicesForCampaign,
} from "@/features/invoices/db";
import { paymentTermsDaysFor } from "@/features/invoices/payment-terms";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { isStripeHeldSettlementCurrency } from "@/features/payouts/settlement-currency";
import { getStripeAvailableBalance } from "@/features/payouts/stripe";
import { deriveVatTreatment } from "@/features/self-billed-invoices/vat-treatment";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { getRatesForBase } from "@/lib/fx";
import { getLocale, getTimeZone } from "@/lib/locale";
import { asCents } from "@/lib/money";
import { whenObjectId } from "@/lib/object-id";

const loadCampaign = cache(whenObjectId(getAdminCampaignWithRelations));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  await requireAdmin();
  const { id } = await params;
  const campaign = await loadCampaign(id);
  return { title: campaign ? `${campaign.name} · Campaigns` : "Campaigns" };
}

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;

  const [campaign, locale, timeZone] = await Promise.all([
    loadCampaign(id),
    getLocale(),
    getTimeZone(),
  ]);

  if (!campaign) {
    notFound();
  }

  const isDraft = campaign.status === "draft";
  const isArchived = campaign.archivedAt != null;
  const brandName = campaign.brand.organization.name;
  const paymentTerms = paymentTermsDaysFor(campaign, campaign.brand);
  const brandVatTreatment = deriveBrandVatTreatment(campaign.brand);

  const campaignSummary = {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    currency: campaign.currency,
    brandId: campaign.brandId,
    platformFeeAmount: asCents(campaign.platformFeeAmount),
  };

  const header = (
    hasReleasedPayout: boolean,
    invoice: {
      id: string;
      stripeInvoiceStatus: string | null;
      stripeDashboardUrl: string;
    } | null = null,
  ) => (
    <EntityHeader
      name={campaign.name}
      status={campaignDisplayStatus({
        status: campaign.status,
        archived: isArchived,
      })}
      statusKind="campaign"
      fact={
        <TextLink
          href={`/admin/brands/${campaign.brand.organizationId}`}
          className="hover:text-foreground"
        >
          {brandName}
        </TextLink>
      }
      createdAt={formatDate(campaign.createdAt, { locale })}
      actions={
        <CampaignHeaderActions
          campaignId={campaign.id}
          campaignStatus={campaign.status}
          brandId={campaign.brandId}
          archived={isArchived}
          hasReleasedPayout={hasReleasedPayout}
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
    const [brands, allCreators, fxRates, voidedInvoices, draftInvoiceRaw] =
      await Promise.all([
        getAllBrands(),
        getCreatorsForCampaignCreate(),
        getRatesForBase(campaign.currency.toUpperCase()),
        getVoidedInvoicesForCampaign(id),
        getInvoiceSummaryByCampaignId(id),
      ]);
    const creators = verifiedCreatorsOnly(allCreators);
    const draftInvoice = draftInvoiceRaw
      ? {
          ...draftInvoiceRaw,
          stripeDashboardUrl: stripeDashboardUrl(
            `invoices/${draftInvoiceRaw.stripeInvoiceId}`,
          ),
        }
      : null;

    const draftRows: SettlementRow[] = campaign.lineItems.map((li) =>
      buildSettlementRow({
        lineItemId: li.id,
        brief: li.description,
        amountCents: asCents(li.amount),
        vatTreatment: deriveVatTreatment(li.creator),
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
        invoiceAmountRefunded: null,
        invoiceAmountCredited: null,
        campaignCancelled: false,
      }),
    );

    const draftTotals = buildSettlementTotals(
      draftRows,
      asCents(campaign.platformFeeAmount),
      null,
      brandVatTreatment,
    );

    return (
      <div className="container mx-auto space-y-6">
        <BreadcrumbOverride segment={id} label={campaign.name} />
        {header(false, draftInvoice)}
        <EditCampaignForm
          initialData={campaign}
          brands={brands}
          creators={creators}
          lineItems={campaign.lineItems.map((li) => ({
            id: li.id,
            description: li.description,
            amount: asCents(li.amount),
            creatorId: li.creatorId,
          }))}
          fxRates={fxRates}
          brandName={brandName}
          invoiceTotal={draftTotals.invoiceTotal}
          locale={locale}
          timeZone={timeZone}
          brandVatTreatment={brandVatTreatment}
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
      amountCents: asCents(li.amount),
      vatTreatment: deriveVatTreatment(li.creator),
      campaignCurrency: campaign.currency,
      creatorOrganizationId: li.creator.organizationId,
      creatorName: li.creator.organization.name,
      creatorCurrency: li.creator.currency,
      fxRate: fxRates?.[li.creator.currency.toUpperCase()] ?? null,
      payoutMode: li.creator.payoutMode,
      deliverable: li.deliverable
        ? {
            id: li.deliverable.id,
            status: li.deliverable.status,
            deadline: li.deliverable.deadline,
            publishedUrl: li.deliverable.publishedUrl,
          }
        : null,
      trackedLink: li.deliverable?.trackedLink ?? null,
      payout: payout
        ? {
            id: payout.id,
            stripeTransferId: payout.stripeTransferId,
            transferAmount: payout.transfer?.amount ?? null,
            transferAmountReversed: payout.transfer?.amountReversed ?? null,
            transferCurrency: payout.transfer?.currency ?? null,
            selfBilling: payout.selfBillingStatus,
            selfBilledUrl: payout.selfBilledInvoice?.hostedUrl ?? null,
            selfBilledNumber: payout.selfBilledInvoice?.number ?? null,
          }
        : null,
      invoiceStatus,
      invoiceFundsAvailableAt: invoice?.fundsAvailableAt ?? null,
      invoiceAmountRefunded: invoice?.amountRefunded ?? null,
      invoiceAmountCredited: invoice?.amountCredited ?? null,
      campaignCancelled: campaign.status === "cancelled",
    });
  });

  const { subtotal, invoiceTotal } = buildSettlementTotals(
    rows,
    asCents(campaign.platformFeeAmount),
    invoice,
    brandVatTreatment,
  );

  const voidedInvoices = invoiceHistory.filter(
    (i) => i.stripeInvoiceStatus === "void" && i.id !== invoice?.id,
  );

  const events = buildCampaignActivity({
    campaign,
    invoice,
    payouts,
    invoiceTotal,
    voidedInvoices: voidedInvoicesForActivity(invoiceHistory),
  });

  const locked = isCampaignLocked(campaign);

  const payoutCount = rows.filter(
    (r) => r.eligible && !r.payout?.transferId,
  ).length;

  const hasUnreleasedPayout = rows.some(
    (r) => r.payout && !r.payout.transferId,
  );

  const availableBalanceCents =
    invoice?.stripeInvoiceStatus === "paid" &&
    isStripeHeldSettlementCurrency(campaign.currency) &&
    hasUnreleasedPayout
      ? await getStripeAvailableBalance(campaign.currency)
      : null;

  const stripeBalanceUrl = stripeDashboardUrl("balance");

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={campaign.name} />
      {header(
        payouts.some((p) => p.stripeTransferId != null),
        invoice,
      )}
      <SettlementActionsProvider>
        <CampaignEditor
          campaignId={campaign.id}
          brandId={campaign.brandId}
          brief={campaign.brief}
          internalNotes={campaign.internalNotes}
          targetDate={campaign.targetDate}
          destinationUrl={campaign.destinationUrl}
          locked={locked}
        >
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
            <aside className="order-first xl:sticky xl:top-20 xl:order-last">
              <NextActionCard
                campaign={campaignSummary}
                locked={locked}
                brandName={brandName}
                invoice={invoice}
                invoiceTotal={invoiceTotal}
                rows={rows}
                availableBalanceCents={availableBalanceCents}
                stripeBalanceUrl={stripeBalanceUrl}
                previousInvoices={voidedInvoices}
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
                      ourShare={campaignSummary.platformFeeAmount}
                    />
                  ),
                  details: (
                    <InvoiceFacts
                      referenceId={campaign.referenceId}
                      paymentTermsDays={paymentTerms}
                      dueDate={invoice?.stripeInvoiceDueDate ?? null}
                      paid={invoice?.stripeInvoiceStatus === "paid"}
                      locale={locale}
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
                    <CampaignTargetDateField />
                    <CampaignDestinationField />
                    <CampaignBriefField />
                    <DeliverablesTable
                      rows={rows}
                      campaignId={campaign.id}
                      campaignStatus={campaign.status}
                      currency={campaign.currency}
                      locked={locked}
                    />
                  </div>
                }
                payouts={
                  <PayoutsTable
                    rows={rows}
                    currency={campaign.currency}
                    releaseLock={locked ? lockedReleaseMessage(campaign) : null}
                  />
                }
              />
              <CampaignNotesField />
              <ActivityLog events={events} />
            </div>
          </div>
        </CampaignEditor>
      </SettlementActionsProvider>
    </div>
  );
}
