import { notFound } from "next/navigation";
import { DetailHeader } from "@/components/shared/admin/shared/detail-header";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { stripeDashboardUrl } from "@/config/stripe";
import { getAllBrands } from "@/features/brands/db";
import {
  ActivateDialog,
  CampaignLifecycle,
  CancelCampaignButton,
} from "@/features/campaigns/components/admin/campaign-lifecycle";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
import { CampaignReadOnlyDetails } from "@/features/campaigns/components/admin/campaign-read-only-details";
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

  const [brands, allCreators] = await Promise.all([
    getAllBrands(),
    getCreatorsForCampaignCreate(),
  ]);

  const creators = verifiedCreatorsOnly(allCreators);

  // FX rate map for the editable table's estimate column. Loaded server-side
  // so the table can show rough payouts on first render; non-authoritative.
  const fxRates = isDraft
    ? await getRatesForBase(campaign.currency.toUpperCase())
    : null;

  const previewRows: LineItemPreviewRow[] = isDraft
    ? []
    : await Promise.all(
        campaign.lineItems.map(async (li) => {
          const targetCurrency = li.creator.currency;
          const estimatedAmountCents = await convertCents(
            li.amount,
            campaign.currency,
            targetCurrency,
          );
          return {
            id: li.id,
            description: li.description,
            amountCents: li.amount,
            creator: {
              name: li.creator.organization.name,
              currency: targetCurrency,
              primaryChannel: null,
            },
            estimatedAmountCents,
            deliverable: li.deliverable
              ? {
                  id: li.deliverable.id,
                  status: li.deliverable.status,
                  description: li.deliverable.description,
                }
              : null,
            payoutMode: li.creator.payoutMode === "auto" ? "auto" : "manual",
          };
        }),
      );

  const rawPayouts = isDraft ? [] : await getPayoutsByCampaignId(id);
  const payouts = rawPayouts.length > 0 ? toEnrichedPayouts(rawPayouts) : [];

  const pendingDeliverableIds = previewRows
    .filter((r) => r.deliverable && r.deliverable.status !== "approved")
    .map((r) => r.deliverable?.id)
    .filter((id): id is string => Boolean(id));

  const invoice = await getInvoiceSummaryByCampaignId(id);
  const invoicePaid = invoice?.stripeInvoiceStatus === "paid";
  const invoiceForLifecycle = invoice
    ? {
        ...invoice,
        stripeDashboardUrl: stripeDashboardUrl(
          `invoices/${invoice.stripeInvoiceId}`,
        ),
      }
    : null;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={campaign.name} />

      <DetailHeader
        name={campaign.name}
        status={campaign.status}
        showAvatar={false}
        subtitle={
          <>
            <span>{campaign.brand?.organization.name || "No brand"}</span>
            <span className="text-muted-foreground">·</span>
            <span>Created {formatDate(campaign.createdAt, { locale })}</span>
          </>
        }
        actions={
          isDraft && (
            <>
              <CancelCampaignButton campaign={campaign} />
              <ActivateDialog
                campaign={campaign}
                platformFeeAmount={campaign.platformFeeAmount}
              />
            </>
          )
        }
      />

      {isDraft ? (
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
      ) : (
        <div className="grid gap-x-12 gap-y-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <CampaignReadOnlyDetails
              campaign={campaign}
              previewRows={previewRows}
              payouts={payouts}
              invoice={invoiceForLifecycle}
              invoicePaid={invoicePaid}
            />
          </div>
          <div className="lg:sticky lg:top-20 lg:self-start">
            <CampaignLifecycle
              campaign={campaign}
              invoice={invoiceForLifecycle}
              payouts={payouts}
              invoicePaid={invoicePaid}
              platformFeeAmount={campaign.platformFeeAmount}
              pendingDeliverableIds={pendingDeliverableIds}
            />
          </div>
        </div>
      )}
    </div>
  );
}
