import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAllBrands } from "@/features/brands/db";
import {
  CampaignLifecycle,
  CancelCampaignButton,
} from "@/features/campaigns/components/admin/campaign-lifecycle";
import type { LineItemPreviewRow } from "@/features/campaigns/components/admin/campaign-line-items-table";
import { EditCampaignForm } from "@/features/campaigns/components/admin/edit-campaign-form";
import { getAdminCampaignWithRelations } from "@/features/campaigns/db";
import {
  getCreatorsForCampaignCreate,
  verifiedCreatorsOnly,
} from "@/features/creators/db";
import {
  getPayoutsByCampaignId,
  toEnrichedPayouts,
} from "@/features/payouts/db";
import { requireAdmin } from "@/lib/auth-helpers";
import { formatDate } from "@/lib/format";
import { convertCents, getRatesForBase } from "@/lib/fx";
import { getLocale } from "@/lib/locale";
import { db } from "@/lib/prisma";
import { notFound } from "next/navigation";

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

  const [brands, allCreators] = await Promise.all([
    getAllBrands(),
    getCreatorsForCampaignCreate(),
  ]);

  const creators = verifiedCreatorsOnly(allCreators);

  // FX rate map for the editable table's estimate column. Loaded server-side
  // so the table can show rough payouts on first render; non-authoritative.
  const fxRates = await getRatesForBase(campaign.currency.toUpperCase());

  // Preview rows are only rendered when the campaign is past draft, but
  // building them is cheap enough to do unconditionally — keeps the page
  // server component simple.
  const previewRows: LineItemPreviewRow[] = await Promise.all(
    campaign.lineItems.map(async (li) => {
      const targetCurrency = li.creator.currency;
      const estimatedAmountCents =
        targetCurrency === campaign.currency
          ? null
          : await convertCents(li.amount, campaign.currency, targetCurrency);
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
      };
    }),
  );

  const rawPayouts = await getPayoutsByCampaignId(id);
  const payouts = rawPayouts.length > 0 ? toEnrichedPayouts(rawPayouts) : [];

  const invoice = await db.invoice.findFirst({
    where: { campaignId: id },
    select: {
      stripeInvoiceStatus: true,
      stripeInvoicePaidAt: true,
      stripeInvoiceDueDate: true,
      stripeInvoiceAmountDue: true,
      stripeInvoiceHostedUrl: true,
      currency: true,
      createdAt: true,
    },
  });
  const invoicePaid = invoice?.stripeInvoiceStatus === "paid";

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={id} label={campaign.name} />

      <div className="flex items-center gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15 dark:bg-primary/15 dark:ring-primary/20">
          <span className="text-[15px] font-semibold tracking-tight text-primary">
            {campaign.name.slice(0, 2).toUpperCase()}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-semibold tracking-tight truncate leading-tight">
              {campaign.name}
            </h1>
            <StatusBadge status={campaign.status} />
          </div>
          <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
            <span>{campaign.brand?.organization.name || "No brand"}</span>
            <span className="text-muted-foreground">·</span>
            <span>Created {formatDate(campaign.createdAt, { locale })}</span>
          </div>
        </div>
        <CancelCampaignButton campaign={campaign} />
      </div>

      <AnimatedTabs
        defaultValue="overview"
        urlParam="tab"
        tabs={["overview", "details"]}
        className="w-full space-y-6"
      >
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="details">Details</TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">
          <CampaignLifecycle
            campaign={campaign}
            invoice={invoice}
            payouts={payouts}
            invoicePaid={invoicePaid}
            platformFeeAmount={campaign.platformFeeAmount}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="details">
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
            previewRows={previewRows}
            fxRates={fxRates}
          />
        </AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}
